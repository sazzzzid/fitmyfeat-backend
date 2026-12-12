import {
  CanActivate,
  ExecutionContext,
  HttpException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Request } from 'express';
import { ROLE_NAMES } from '../access-control/role-names.js';
import type { AuthenticatedUser } from '../../shared/http/authenticated-user.interface.js';
import { isHealthPath } from '../../infrastructure/health/health-paths.js';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { PlatformSettingsService } from './platform-settings.service.js';
import { RATE_LIMITED, isRateLimited } from './platform-settings-rules.js';

@Injectable()
export class PlatformPolicyGuard implements CanActivate {
  private readonly hits = new Map<string, { started: number; count: number }>();

  constructor(
    private readonly settings: PlatformSettingsService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser }>();
    const path = (request.path ?? request.url ?? '').split('?')[0] ?? '';
    // Health routes skip maintenance and rate limiting, and read no settings,
    // so /health/live never touches the database.
    if (isHealthPath(path)) {
      return true;
    }
    const current = (await this.settings.read()) ?? {
      maintenance: false,
      maintenanceMessage: 'Platform is under maintenance',
      rateLimitPerMinute: 0,
    };
    if (current.rateLimitPerMinute > 0) {
      const count = this.hit(request.ip ?? 'unknown');
      if (isRateLimited(count, current.rateLimitPerMinute)) {
        throw new HttpException(RATE_LIMITED, 429);
      }
    }
    if (!current.maintenance || path === '/auth/sign-in') {
      return true;
    }
    const user = request.user;
    if (user && (await this.isSuperAdmin(user.roleId))) {
      return true;
    }
    throw new ServiceUnavailableException(current.maintenanceMessage);
  }

  private hit(key: string): number {
    const now = Date.now();
    const window = this.hits.get(key);
    if (!window || now - window.started >= 60_000) {
      this.hits.set(key, { started: now, count: 1 });
      return 1;
    }
    window.count += 1;
    return window.count;
  }

  private async isSuperAdmin(roleId: string): Promise<boolean> {
    const role = await this.prisma.role.findUnique({ where: { id: roleId } });
    return role?.name === ROLE_NAMES.superAdmin;
  }
}
