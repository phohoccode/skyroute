import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { IsNull, LessThan, Not } from 'typeorm';
import { DataSource } from 'typeorm';

import { StructuredLoggerService } from '@api/common/logging/structured-logger.service';
import { flightLogMalwareScanConfig } from '@api/config/flight-log-malware-scan.config';

import {
  FlightLogScanStatus,
  FlightLogSourceFileStorageStatus,
} from '../entities/flight-log.enums';
import { FlightLogSourceFile } from '../entities/flight-log-source-file.entity';
import {
  FLIGHT_LOG_OBJECT_STORAGE,
  type FlightLogObjectStorage,
} from '../storage/flight-log-object-storage';
import { objectKeyHash } from './flight-log-scan.contract';

@Injectable()
export class FlightLogQuarantineCleanupService implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | undefined;

  public constructor(
    private readonly dataSource: DataSource,
    @Inject(FLIGHT_LOG_OBJECT_STORAGE) private readonly storage: FlightLogObjectStorage,
    @Inject(flightLogMalwareScanConfig.KEY)
    private readonly config: ConfigType<typeof flightLogMalwareScanConfig>,
    private readonly logger: StructuredLoggerService,
  ) {}

  public async onModuleInit(): Promise<void> {
    await this.cleanupExpired().catch(() => undefined);
    this.timer = setInterval(
      () => void this.cleanupExpired().catch(() => undefined),
      this.config.cleanupIntervalMs,
    );
    this.timer.unref();
  }

  public onModuleDestroy(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
  }

  public async cleanupExpired(now = new Date()): Promise<number> {
    const repository = this.dataSource.getRepository(FlightLogSourceFile);
    const clean = await repository.find({
      where: {
        quarantineObjectKey: Not(IsNull()),
        scanStatus: FlightLogScanStatus.CLEAN,
      },
      order: { id: 'ASC' },
      take: this.config.cleanupBatchSize,
    });
    const infectedBefore = new Date(now.getTime() - this.config.infectedRetentionMs);
    const failedBefore = new Date(now.getTime() - this.config.failedRetentionMs);
    const expired = await repository.find({
      where: [
        {
          rejectedObjectKey: Not(IsNull()),
          scanCompletedAt: LessThan(infectedBefore),
          scanStatus: FlightLogScanStatus.INFECTED,
        },
        {
          quarantineObjectKey: Not(IsNull()),
          scanCompletedAt: LessThan(failedBefore),
          scanStatus: FlightLogScanStatus.SCAN_FAILED,
        },
      ],
      order: { id: 'ASC' },
      take: this.config.cleanupBatchSize,
    });
    let cleaned = 0;
    for (const source of [...clean, ...expired]) {
      const key =
        source.scanStatus === FlightLogScanStatus.INFECTED
          ? source.rejectedObjectKey
          : source.quarantineObjectKey;
      if (key === null) continue;
      try {
        await this.storage.deleteUncommittedOriginal(key);
        await repository.update(
          { id: source.id, scanStatus: source.scanStatus },
          source.scanStatus === FlightLogScanStatus.INFECTED
            ? { rejectedObjectKey: null }
            : {
                quarantineObjectKey: null,
                ...(source.scanStatus === FlightLogScanStatus.SCAN_FAILED
                  ? { storageStatus: FlightLogSourceFileStorageStatus.ORPHANED }
                  : {}),
              },
        );
        cleaned += 1;
      } catch {
        this.logger.warn(
          'Flight Log retained-object cleanup failed',
          { objectKeyHash: objectKeyHash(key), sourceFileId: source.id },
          FlightLogQuarantineCleanupService.name,
        );
      }
    }
    return cleaned;
  }
}
