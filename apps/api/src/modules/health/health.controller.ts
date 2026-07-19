import { Controller, Get, Res } from '@nestjs/common';

import { Public } from '@api/common/auth/public.decorator';

import { HealthService } from './health.service';
import type { HealthResponse } from './health.types';

type StatusResponse = {
  statusCode: number;
};

@Controller('health')
export class HealthController {
  public constructor(private readonly health: HealthService) {}

  @Get()
  @Public()
  public async check(
    @Res({ passthrough: true }) response: StatusResponse,
  ): Promise<HealthResponse> {
    const result = await this.health.check();

    response.statusCode = result.status === 'ok' ? 200 : 503;

    return result;
  }
}
