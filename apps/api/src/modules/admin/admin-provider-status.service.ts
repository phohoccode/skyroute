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
    const [database, redis, queue, storage, providers] = await Promise.all([
      this.checkDependency('MYSQL', 'MySQL', () => this.database.check()),
      this.checkDependency('REDIS', 'Redis', () => this.redis.check()),
      this.checkQueue(),
      this.checkObjectStorage(),
      this.checkProviders(),
    ]);
    const components = [
      {
        key: 'API',
        label: 'API',
        latencyMs: 0,
        lastSuccessfulCheck: generatedAt,
        message: 'The API is responding.',
        status: 'UP' as const,
      },
      database,
      redis,
      queue,
      storage,
      this.checkMalwareScanner(),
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

  private checkMalwareScanner(): AdminProviderComponent {
    if (this.malwareScanner === undefined)
      return {
        key: 'MALWARE_SCANNER',
        label: 'Malware scanner',
        latencyMs: null,
        lastSuccessfulCheck: null,
        message: 'Malware scanner status is unavailable.',
        status: 'UNKNOWN',
      };
    const status = this.malwareScanner.status();
    const lastSuccess = status.lastSuccessfulScanAt?.toISOString() ?? null;
    const failedAfterSuccess =
      status.lastFailureAt !== null &&
      (status.lastSuccessfulScanAt === null || status.lastFailureAt > status.lastSuccessfulScanAt);
    return {
      key: 'MALWARE_SCANNER',
      label: 'Malware scanner',
      latencyMs: null,
      lastSuccessfulCheck: lastSuccess,
      message: !status.configured
        ? 'Malware scanner is not configured; uploads remain quarantined.'
        : failedAfterSuccess
          ? 'Recent malware scans failed; uploads fail closed in quarantine.'
          : lastSuccess === null && status.provider === 'CLAMAV'
            ? 'Malware scanner is configured but has not completed a scan yet.'
            : 'Malware scanner is configured and operational.',
      status: !status.configured
        ? 'DOWN'
        : failedAfterSuccess
          ? 'DEGRADED'
          : lastSuccess === null && status.provider === 'CLAMAV'
            ? 'UNKNOWN'
            : 'UP',
    };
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
      message: up ? `${label} is reachable.` : `${label} is unavailable.`,
      status: up ? 'UP' : 'DOWN',
    };
  }

  private async checkQueue(): Promise<AdminProviderComponent> {
    const started = performance.now();
    try {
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
      return {
        key: 'ANALYSIS_QUEUE',
        label: 'Analysis queue',
        latencyMs: Math.round(performance.now() - started),
        lastSuccessfulCheck: new Date().toISOString(),
        message: degraded ? 'Queue backlog requires attention.' : 'Queue is responding normally.',
        queueCounts,
        status: degraded ? 'DEGRADED' : 'UP',
      };
    } catch {
      return {
        key: 'ANALYSIS_QUEUE',
        label: 'Analysis queue',
        latencyMs: Math.round(performance.now() - started),
        lastSuccessfulCheck: null,
        message: 'Queue status is unavailable.',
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
        label: 'Object storage',
        latencyMs: Math.round(performance.now() - started),
        lastSuccessfulCheck: new Date().toISOString(),
        message: 'Object storage bucket is reachable.',
        status: 'UP',
      };
    } catch {
      return {
        key: 'OBJECT_STORAGE',
        label: 'Object storage',
        latencyMs: Math.round(performance.now() - started),
        lastSuccessfulCheck: null,
        message: 'Object storage is unavailable.',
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
            label: 'Analysis providers',
            latencyMs: null,
            lastSuccessfulCheck: null,
            message: 'No provider snapshot has been recorded yet.',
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
              ? 'Latest provider snapshot is fresh.'
              : 'Latest provider snapshot is stale or unavailable.',
          providerFreshness: snapshot.freshnessStatus,
          status,
        };
      });
    } catch {
      return [
        {
          key: 'ANALYSIS_PROVIDERS',
          label: 'Analysis providers',
          latencyMs: null,
          lastSuccessfulCheck: null,
          message: 'Provider snapshot status is unavailable.',
          status: 'UNKNOWN',
        },
      ];
    }
  }
}
