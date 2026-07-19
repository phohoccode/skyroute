import { Inject, Injectable } from '@nestjs/common';
import { type ConfigType } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { healthConfig } from '@api/config/health.config';

import { withHealthCheckTimeout } from './health-timeout';
import type { DependencyHealth } from './health.types';

@Injectable()
export class DatabaseHealthIndicator {
  public constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject(healthConfig.KEY)
    private readonly config: ConfigType<typeof healthConfig>,
  ) {}

  public async check(): Promise<DependencyHealth> {
    if (!this.dataSource.isInitialized) {
      return { status: 'down' };
    }

    try {
      await withHealthCheckTimeout(
        this.dataSource.query<readonly unknown[]>('SELECT 1'),
        this.config.timeoutMs,
      );

      return { status: 'up' };
    } catch {
      return { status: 'down' };
    }
  }
}
