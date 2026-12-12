import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../persistence/prisma/prisma.service.js';
import { DATABASE_UNAVAILABLE, READY_TIMEOUT_MS } from './health-paths.js';

export interface HealthStatus {
  status: 'ok';
}

@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

  getHello(): string {
    return 'Hello World!';
  }

  /** Process is up. Never touches the database. */
  live(): HealthStatus {
    return { status: 'ok' };
  }

  /** Database answers `SELECT 1` within the timeout, else 503. */
  async ready(timeoutMs = READY_TIMEOUT_MS): Promise<HealthStatus> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
    });
    try {
      await Promise.race([this.prisma.$queryRaw`SELECT 1`, timeout]);
      return { status: 'ok' };
    } catch {
      throw new ServiceUnavailableException(DATABASE_UNAVAILABLE);
    } finally {
      clearTimeout(timer);
    }
  }
}
