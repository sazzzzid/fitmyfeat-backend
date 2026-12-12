import { Controller, Get } from '@nestjs/common';
import { Public } from '../../shared/http/decorators/public.decorator.js';
import { HealthService } from './health.service.js';

@Controller()
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  /** Legacy alias, kept for one release (BE-P1-01). Use GET /health/live. */
  @Public()
  @Get()
  getHello(): string {
    return this.healthService.getHello();
  }

  @Public()
  @Get('health/live')
  live() {
    return this.healthService.live();
  }

  @Public()
  @Get('health/ready')
  ready() {
    return this.healthService.ready();
  }
}
