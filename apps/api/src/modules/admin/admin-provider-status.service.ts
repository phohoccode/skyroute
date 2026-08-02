import { HeadBucketCommand } from '@aws-sdk/client-s3';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AnalysisQueueService } from '@api/modules/analyses/analysis-queue.service';
import { ProviderFreshnessStatus } from '@api/modules/analyses/entities/analysis.enums';
import { AnalysisProviderSnapshot } from '@api/modules/analyses/entities/analysis-provider-snapshot.entity';
import {
  createObjectStorageClient,
  type ObjectStorageSettings,
  validateObjectStorageCredentials,
} from '@api/modules/flight-logs/storage/s3-flight-log-object-storage.service';
import { DatabaseHealthIndicator } from '@api/modules/health/database-health.indicator';
import { withHealthCheckTimeout } from '@api/modules/health/health-timeout';
import { RedisHealthIndicator } from '@api/modules/health/redis-health.indicator';
import {
  FLIGHT_LOG_MALWARE_SCANNER,
  type MalwareScanner,
} from '@api/modules/flight-logs/security/malware-scanner';

export const ADMIN_PROVIDER_STATUS_POLICY_VERSION = 'admin-provider-status-v1';
export const ADMIN_PROVIDER_STATUS_CACHE_MS = 10_000;
export const ADMIN_QUEUE_DEGRADED_WAITING_COUNT = 100;
export const ADMIN_QUEUE_DEGRADED_FAILED_COUNT = 10;

export type AdminProviderStatus = 'DEGRADED' | 'DOWN' | 'UNKNOWN' | 'UP';
export type AdminProviderComponent = Readonly<{
  key: string;
  label: string;
  latencyMs: number | null;
  lastSuccessfulCheck: string | null;
  message: string;
  providerFreshness?: string;
  queueCounts?: Readonly<{ active: number; delayed: number; failed: number; waiting: number }>;
  scannerAssurance?: 'LIVE_ANTIVIRUS' | 'TEST_SCANNER' | 'UNAVAILABLE';
  scannerEngineVersion?: string | null;
  scannerSignatureVersion?: string | null;
  status: AdminProviderStatus;
}>;

type CachedStatus = Readonly<{ expiresAt: number; value: AdminProviderStatusResponse }>;
type AdminProviderStatusResponse = Readonly<{
  components: readonly AdminProviderComponent[];
  generatedAt: string;
  overallStatus: AdminProviderStatus;
  policyVersion: typeof ADMIN_PROVIDER_STATUS_POLICY_VERSION;
}>;

@Injectable()
export class AdminProviderStatusService {
  private cache: CachedStatus | undefined;

  public constructor(
    private readonly database: DatabaseHealthIndicator,
    private readonly redis: RedisHealthIndicator,
    private readonly queue: AnalysisQueueService,
    private readonly config: ConfigService,
    @InjectRepository(AnalysisProviderSnapshot)
    private readonly providerSnapshots: Repository<AnalysisProviderSnapshot>,
    @Optional()
    @Inject(FLIGHT_LOG_MALWARE_SCANNER)
    private readonly malwareScanner?: MalwareScanner,
  ) {}

  public async get(force = false): Promise<AdminProviderStatusResponse> {
    if (!force && this.cache && this.cache.expiresAt > Date.now()) return this.cache.value;
    const generatedAt = new Date().toISOString();
    const [database, redis, queue, storage, malwareScanner, providers] = await Promise.all([
      this.checkDependency('MYSQL', 'MySQL', () => this.database.check()),
      this.checkDependency('REDIS', 'Redis', () => this.redis.check()),
      this.checkQueue(),
      this.checkObjectStorage(),
      this.checkMalwareScanner(),
      this.checkProviders(),
    ]);
    const components = [
      {
        key: 'API',
        label: 'API',
        latencyMs: 0,
        lastSuccessfulCheck: generatedAt,
        message: 'API đang phản hồi.',
        status: 'UP' as const,
      },
      database,
      redis,
      queue,
      storage,
      malwareScanner,
      ...providers,
    ];
    const overallStatus = components.some((item) => item.status === 'DOWN')
      ? 'DOWN'
      : components.some((item) => item.status === 'DEGRADED' || item.status === 'UNKNOWN')
        ? 'DEGRADED'
        : 'UP';
    const value = {
      components,
      generatedAt,
      overallStatus,
      policyVersion: ADMIN_PROVIDER_STATUS_POLICY_VERSION,
    } as const;
    this.cache = { expiresAt: Date.now() + ADMIN_PROVIDER_STATUS_CACHE_MS, value };
    return value;
  }

  private async checkMalwareScanner(): Promise<AdminProviderComponent> {
    if (this.malwareScanner === undefined)
      return {
        key: 'MALWARE_SCANNER',
        label: 'Trình quét mã độc',
        latencyMs: null,
        lastSuccessfulCheck: null,
        message: 'Không thể xác định trạng thái trình quét mã độc.',
        scannerAssurance: 'UNAVAILABLE',
        status: 'UNKNOWN',
      };
    const startedAt = performance.now();
    try {
      const health = await this.malwareScanner.checkHealth();
      if (!health.realAntivirus) {
        return {
          key: 'MALWARE_SCANNER',
          label: 'Bộ quét kiểm thử',
          latencyMs: Math.round(performance.now() - startedAt),
          lastSuccessfulCheck: new Date().toISOString(),
          message: 'Môi trường hiện không sử dụng phần mềm chống mã độc thực tế.',
          scannerAssurance: 'TEST_SCANNER',
          scannerEngineVersion: health.engineVersion,
          scannerSignatureVersion: health.signatureVersion,
          status: 'DEGRADED',
        };
      }
      return {
        key: 'MALWARE_SCANNER',
        label: 'Trình quét mã độc',
        latencyMs: Math.round(performance.now() - startedAt),
        lastSuccessfulCheck: health.ready ? new Date().toISOString() : null,
        message: health.ready
          ? 'ClamAV đang phản hồi và sẵn sàng quét tệp.'
          : health.reachable
            ? 'Dịch vụ quét mã độc chưa sẵn sàng.'
            : 'Không thể kết nối tới dịch vụ quét mã độc.',
        scannerAssurance: health.ready ? 'LIVE_ANTIVIRUS' : 'UNAVAILABLE',
        scannerEngineVersion: health.engineVersion,
        scannerSignatureVersion: health.signatureVersion,
        status: health.ready ? 'UP' : 'DOWN',
      };
    } catch {
      return {
        key: 'MALWARE_SCANNER',
        label: 'Trình quét mã độc',
        latencyMs: Math.round(performance.now() - startedAt),
        lastSuccessfulCheck: null,
        message: 'Không thể kết nối tới dịch vụ quét mã độc.',
        scannerAssurance: 'UNAVAILABLE',
        status: 'DOWN',
      };
    }
  }

  private async checkDependency(
    key: string,
    label: string,
    check: () => Promise<Readonly<{ status: 'down' | 'up' }>>,
  ): Promise<AdminProviderComponent> {
    const started = performance.now();
    const result = await check();
    const up = result.status === 'up';
    return {
      key,
      label,
      latencyMs: Math.round(performance.now() - started),
      lastSuccessfulCheck: up ? new Date().toISOString() : null,
      message: up ? `Có thể kết nối với ${label}.` : `${label} không khả dụng.`,
      status: up ? 'UP' : 'DOWN',
    };
  }

  private async checkQueue(): Promise<AdminProviderComponent> {
    const started = performance.now();
    try {
      const worker = this.queue.getWorkerStatus();
      const counts = await this.queue
        .getQueue()
        .getJobCounts('active', 'delayed', 'failed', 'waiting');
      const queueCounts = {
        active: counts.active ?? 0,
        delayed: counts.delayed ?? 0,
        failed: counts.failed ?? 0,
        waiting: counts.waiting ?? 0,
      };
      const degraded =
        queueCounts.waiting >= ADMIN_QUEUE_DEGRADED_WAITING_COUNT ||
        queueCounts.failed >= ADMIN_QUEUE_DEGRADED_FAILED_COUNT;
      const workerUnavailable = !worker.enabled || !worker.registered;
      return {
        key: 'ANALYSIS_QUEUE',
        label: 'Hàng đợi phân tích',
        latencyMs: Math.round(performance.now() - started),
        lastSuccessfulCheck: new Date().toISOString(),
        message: workerUnavailable
          ? 'Dịch vụ xử lý phân tích chưa đăng ký với hàng đợi.'
          : degraded
            ? 'Tồn đọng trong hàng đợi cần được xem xét.'
            : 'Hàng đợi đang phản hồi bình thường.',
        queueCounts,
        status: workerUnavailable ? 'DOWN' : degraded ? 'DEGRADED' : 'UP',
      };
    } catch {
      return {
        key: 'ANALYSIS_QUEUE',
        label: 'Hàng đợi phân tích',
        latencyMs: Math.round(performance.now() - started),
        lastSuccessfulCheck: null,
        message: 'Không thể xác định trạng thái hàng đợi.',
        status: 'DOWN',
      };
    }
  }

  private async checkObjectStorage(): Promise<AdminProviderComponent> {
    const started = performance.now();
    try {
      const settings = this.config.getOrThrow<ObjectStorageSettings>('objectStorage');
      validateObjectStorageCredentials(settings);
      const timeoutMs = this.config.getOrThrow<Readonly<{ timeoutMs: number }>>('health').timeoutMs;
      const client = createObjectStorageClient(settings);
      try {
        await withHealthCheckTimeout(
          client.send(new HeadBucketCommand({ Bucket: settings.bucket })),
          timeoutMs,
        );
      } finally {
        client.destroy();
      }
      return {
        key: 'OBJECT_STORAGE',
        label: 'Lưu trữ đối tượng',
        latencyMs: Math.round(performance.now() - started),
        lastSuccessfulCheck: new Date().toISOString(),
        message: 'Có thể kết nối với bucket lưu trữ đối tượng.',
        status: 'UP',
      };
    } catch {
      return {
        key: 'OBJECT_STORAGE',
        label: 'Lưu trữ đối tượng',
        latencyMs: Math.round(performance.now() - started),
        lastSuccessfulCheck: null,
        message: 'Lưu trữ đối tượng không khả dụng.',
        status: 'DOWN',
      };
    }
  }

  private async checkProviders(): Promise<readonly AdminProviderComponent[]> {
    try {
      const snapshots = await this.providerSnapshots.find({
        order: { createdAt: 'DESC' },
        take: 100,
      });
      const latest = new Map<string, AnalysisProviderSnapshot>();
      for (const snapshot of snapshots) {
        if (!latest.has(snapshot.providerName)) latest.set(snapshot.providerName, snapshot);
      }
      if (latest.size === 0) {
        return [
          {
            key: 'ANALYSIS_PROVIDERS',
            label: 'Nhà cung cấp dữ liệu phân tích',
            latencyMs: null,
            lastSuccessfulCheck: null,
            message: 'Chưa ghi nhận snapshot nào của nhà cung cấp.',
            status: 'UNKNOWN',
          },
        ];
      }
      return [...latest.values()].map((snapshot) => {
        const status =
          snapshot.freshnessStatus === ProviderFreshnessStatus.FRESH
            ? 'UP'
            : snapshot.freshnessStatus === ProviderFreshnessStatus.UNKNOWN
              ? 'UNKNOWN'
              : 'DEGRADED';
        return {
          key: `PROVIDER_${snapshot.providerType}_${snapshot.providerName}`,
          label: snapshot.providerName,
          latencyMs: null,
          lastSuccessfulCheck: snapshot.fetchedAt?.toISOString() ?? null,
          message:
            status === 'UP'
              ? 'Snapshot mới nhất của nhà cung cấp còn mới.'
              : 'Snapshot mới nhất của nhà cung cấp đã cũ hoặc không khả dụng.',
          providerFreshness: snapshot.freshnessStatus,
          status,
        };
      });
    } catch {
      return [
        {
          key: 'ANALYSIS_PROVIDERS',
          label: 'Nhà cung cấp dữ liệu phân tích',
          latencyMs: null,
          lastSuccessfulCheck: null,
          message: 'Không thể xác định trạng thái snapshot của nhà cung cấp.',
          status: 'UNKNOWN',
        },
      ];
    }
  }
}
