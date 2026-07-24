import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { healthConfig } from '@api/config/health.config';

import { withHealthCheckTimeout } from './health-timeout';

@Injectable()
export class MigrationHealthIndicator {
  public constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject(healthConfig.KEY) private readonly config: ConfigType<typeof healthConfig>,
  ) {}

  public async check(): Promise<Readonly<{ pending: boolean; status: 'down' | 'up' }>> {
    if (!this.dataSource.isInitialized) return { pending: false, status: 'down' };
    try {
      const pending = await withHealthCheckTimeout(
        this.dataSource.showMigrations(),
        this.config.timeoutMs,
      );
      return { pending, status: pending ? 'down' : 'up' };
    } catch {
      return { pending: false, status: 'down' };
    }
  }
}
