import { Inject, Injectable, Optional } from '@nestjs/common';

import { OperationalAlertService } from '@api/common/operations/operational-alert.service';
import { OperationalMetricsService } from '@api/common/operations/operational-metrics.service';
import {
  FLIGHT_LOG_MALWARE_SCANNER,
  type MalwareScanner,
} from '@api/modules/flight-logs/security/malware-scanner';

import { DatabaseHealthIndicator } from './database-health.indicator';
import type {
  HealthResponse,
  LivenessResponse,
  OperationalHealthComponent,
  ReadinessResponse,
} from './health.types';
import { MigrationHealthIndicator } from './migration-health.indicator';
import { ObjectStorageHealthIndicator } from './object-storage-health.indicator';
import { QueueHealthIndicator } from './queue-health.indicator';
import { RedisHealthIndicator } from './redis-health.indicator';

@Injectable()
export class HealthService {
  private readonly history = new Map<
    string,
    Readonly<{ lastFailureAt: string | null; lastSuccessAt: string | null }>
  >();

  public constructor(
    private readonly database: DatabaseHealthIndicator,
    private readonly redis: RedisHealthIndicator,
    @Optional() private readonly migrations?: MigrationHealthIndicator,
    @Optional() private readonly queue?: QueueHealthIndicator,
    @Optional() private readonly objectStorage?: ObjectStorageHealthIndicator,
    @Optional()
    @Inject(FLIGHT_LOG_MALWARE_SCANNER)
    private readonly malwareScanner?: MalwareScanner,
    @Optional() private readonly alerts?: OperationalAlertService,
    @Optional() private readonly metrics?: OperationalMetricsService,
  ) {}

  public async check(): Promise<HealthResponse> {
    const [database, redis] = await Promise.all([this.database.check(), this.redis.check()]);
    const status = database.status === 'up' && redis.status === 'up' ? 'ok' : 'error';

    return {
      status,
      timestamp: new Date().toISOString(),
      checks: {
        api: { status: 'up' },
        database,
        redis,
      },
    };
  }

  public liveness(): LivenessResponse {
    return { status: 'UP', timestamp: new Date().toISOString() };
  }

  public async readiness(): Promise<ReadinessResponse> {
    const [database, redis, migrations, queue, objectStorage, scanner] = await Promise.all([
      this.measure('MYSQL', true, () => this.database.check()),
      this.measure('REDIS', true, () => this.redis.check()),
      this.measure('MIGRATIONS', true, () => this.migrations?.check()),
      this.measure('ANALYSIS_QUEUE', true, () => this.queue?.check()),
      this.measure('OBJECT_STORAGE', true, () => this.objectStorage?.check()),
      this.measureMalwareScanner(),
    ]);
    const components = [database, redis, migrations, queue, objectStorage, scanner];
    const ready = components.every((component) => !component.required || component.status === 'UP');
    this.metrics?.setGauge('readiness_status', ready ? 1 : 0);
    for (const component of components) {
      const alertCode = `READINESS_${component.key}`;
      if (component.required && component.status !== 'UP') {
        this.alerts?.open({
          code: alertCode,
          component: component.key,
          runbookKey:
            component.key === 'MIGRATIONS'
              ? 'migration-failure'
              : component.key === 'ANALYSIS_QUEUE'
                ? 'failed-jobs'
                : 'dependency-outage',
          severity: component.status === 'DOWN' ? 'CRITICAL' : 'WARNING',
          summary: `${component.key} đang ngăn API đạt trạng thái sẵn sàng.`,
        });
      } else {
        this.alerts?.resolve(alertCode);
      }
    }
    return {
      components,
      status: ready ? 'READY' : 'NOT_READY',
      timestamp: new Date().toISOString(),
    };
  }

  private async measureMalwareScanner(): Promise<OperationalHealthComponent> {
    const startedAt = performance.now();
    if (this.malwareScanner === undefined) {
      return this.component(
        'MALWARE_SCANNER',
        true,
        'UNKNOWN',
        null,
        'Chưa có phép kiểm tra trạng thái trình quét mã độc.',
        'SCANNER_NOT_CONFIGURED',
      );
    }
    try {
      const health = await this.malwareScanner.checkHealth();
      const latencyMs = Math.round(performance.now() - startedAt);
      if (!health.realAntivirus) {
        return this.component(
          'MALWARE_SCANNER',
          true,
          'DOWN',
          latencyMs,
          'Bộ quét kiểm thử đang hoạt động; chưa có phần mềm chống mã độc thực tế.',
          'DETERMINISTIC_TEST_ACTIVE',
        );
      }
      return this.component(
        'MALWARE_SCANNER',
        true,
        health.ready ? 'UP' : 'DOWN',
        latencyMs,
        health.ready
          ? 'ClamAV đang phản hồi và sẵn sàng quét tệp.'
          : health.reachable
            ? 'Dịch vụ quét mã độc đang khởi động hoặc chưa nạp xong chữ ký.'
            : 'Không thể kết nối tới dịch vụ quét mã độc.',
        health.reasonCode,
      );
    } catch {
      return this.component(
        'MALWARE_SCANNER',
        true,
        'DOWN',
        Math.round(performance.now() - startedAt),
        'Kiểm tra trạng thái trình quét mã độc thất bại.',
        'CLAMAV_UNREACHABLE',
      );
    }
  }

  private async measure(
    key: string,
    required: boolean,
    check: () => Promise<Readonly<{ pending?: boolean; status: 'down' | 'up' }>> | undefined,
  ): Promise<OperationalHealthComponent> {
    const startedAt = performance.now();
    try {
      const result = await check();
      if (result === undefined) {
        return this.component(
          key,
          required,
          'UNKNOWN',
          null,
          `${key} health check is unavailable.`,
          `${key}_CHECK_UNAVAILABLE`,
        );
      }
      const status = result.status === 'up' ? 'UP' : 'DOWN';
      const migrationPending = key === 'MIGRATIONS' && result.pending === true;
      return this.component(
        key,
        required,
        status,
        Math.round(performance.now() - startedAt),
        migrationPending
          ? 'Đang có migration cơ sở dữ liệu chưa được áp dụng.'
          : status === 'UP'
            ? `${key} đã sẵn sàng.`
            : `${key} không khả dụng.`,
        migrationPending ? 'MIGRATIONS_PENDING' : status === 'UP' ? `${key}_READY` : `${key}_DOWN`,
      );
    } catch {
      return this.component(
        key,
        required,
        'DOWN',
        Math.round(performance.now() - startedAt),
        `Kiểm tra trạng thái ${key} thất bại.`,
        `${key}_CHECK_FAILED`,
      );
    }
  }

  private component(
    key: string,
    required: boolean,
    status: OperationalHealthComponent['status'],
    latencyMs: number | null,
    message: string,
    code: string,
  ): OperationalHealthComponent {
    const now = new Date().toISOString();
    const previous = this.history.get(key) ?? { lastFailureAt: null, lastSuccessAt: null };
    const history =
      status === 'UP' ? { ...previous, lastSuccessAt: now } : { ...previous, lastFailureAt: now };
    this.history.set(key, history);
    this.metrics?.setGauge('dependency_health_status', status === 'UP' ? 1 : 0, {
      provider: key,
    });
    return { code, key, latencyMs, message, required, status, ...history };
  }
}
