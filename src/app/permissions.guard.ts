import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../infrastructure/persistence/prisma/prisma.service.js';
import type { Permission } from '../platform/access-control/permissions.js';
import { ROLE_NAMES } from '../platform/access-control/role-names.js';
import { AUTHENTICATED_KEY } from '../shared/http/decorators/authenticated.decorator.js';
import { IS_PUBLIC_KEY } from '../shared/http/decorators/public.decorator.js';
import {
  AUDIT_LOG_KEY,
} from './decorators/require-audit-scope.decorator.js';
import {
  MEMBER_ACCESS_KEY,
  type MemberAccess,
  type MemberAccessRule,
} from './decorators/require-member-access.decorator.js';
import { GYM_FEATURE_KEY } from './decorators/require-gym-feature.decorator.js';
import { REQUIRE_PERMISSION_KEY } from './decorators/require-permission.decorator.js';
import type { GymFeaturePermission } from '../platform/access-control/permissions.js';
import { isGymFeaturePermission } from '../platform/access-control/permissions.js';
import type { AuthenticatedUser } from '../shared/http/authenticated-user.interface.js';

const PERMISSION_DISABLED = 'Permission is disabled';
const SESSION_REQUIRED = 'Authenticated_Session is required';
const STAFF_DISABLED = 'Staff account is disabled';

interface RequestWithUser {
  user?: AuthenticatedUser;
  query?: { scope?: unknown };
}

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (
      this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets) === true
    ) {
      return true;
    }
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    // Identity is available to any signed-in account, including one whose
    // permissions are all disabled. This is not a public route.
    if (
      this.reflector.getAllAndOverride<boolean>(AUTHENTICATED_KEY, targets) ===
      true
    ) {
      if (!request.user) {
        throw new UnauthorizedException(SESSION_REQUIRED);
      }
      return true;
    }
    if (this.reflector.getAllAndOverride<boolean>(AUDIT_LOG_KEY, targets) === true) {
      return this.allowAudit(request);
    }
    const gymFeature = this.reflector.getAllAndOverride<GymFeaturePermission | undefined>(
      GYM_FEATURE_KEY,
      targets,
    );
    if (gymFeature) {
      if (!request.user) {
        throw new UnauthorizedException(SESSION_REQUIRED);
      }
      return this.allowOwnerGymFeature(request.user, gymFeature);
    }
    const access = this.reflector.getAllAndOverride<MemberAccess | MemberAccessRule | undefined>(
      MEMBER_ACCESS_KEY,
      targets,
    );
    if (access) {
      return this.allowMemberAccess(request, readMemberRule(access));
    }
    const permission = this.reflector.getAllAndOverride<Permission | undefined>(
      REQUIRE_PERMISSION_KEY,
      targets,
    );
    if (!permission) {
      throw new ForbiddenException(PERMISSION_DISABLED);
    }
    if (!request.user) {
      throw new UnauthorizedException(SESSION_REQUIRED);
    }
    return this.allowPermission(request.user, permission);
  }

  private async allowAudit(request: RequestWithUser): Promise<boolean> {
    if (!request.user) {
      throw new UnauthorizedException(SESSION_REQUIRED);
    }
    const scope = request.query?.scope;
    if (scope === 'platform') {
      return this.allowPermission(request.user, 'manage_roles');
    }
    if (scope === 'gym') {
      return this.allowOwnerGymFeature(request.user, 'audit_log');
    }
    // A missing or unknown scope is a 400 from the service, not a 403.
    return true;
  }

  private async allowMemberAccess(
    request: RequestWithUser,
    rule: MemberAccessRule,
  ): Promise<boolean> {
    if (!request.user) {
      throw new UnauthorizedException(SESSION_REQUIRED);
    }
    const staff = await this.prisma.staffMember.findUnique({
      where: { userId: request.user.id },
    });
    if (staff) {
      if (staff.disabledAt) {
        throw new ForbiddenException(STAFF_DISABLED);
      }
      const feature = await this.prisma.gymFeaturePermission.findUnique({
        where: {
          gymId_permission: { gymId: staff.gymId, permission: rule.feature },
        },
      });
      if (!feature?.enabled) {
        throw new ForbiddenException(PERMISSION_DISABLED);
      }
      const allowed =
        rule.access === 'view'
          ? staff.canView
          : rule.access === 'create'
            ? staff.canCreate
            : staff.canManage;
      if (!allowed) {
        throw new ForbiddenException(PERMISSION_DISABLED);
      }
      return true;
    }
    return this.allowPermission(request.user, rule.feature);
  }

  private async allowOwnerGymFeature(
    user: AuthenticatedUser,
    feature: GymFeaturePermission,
  ): Promise<boolean> {
    const role = await this.prisma.role.findUnique({
      where: { id: user.roleId },
      select: { name: true },
    });
    if (role?.name !== ROLE_NAMES.gymOwner) {
      throw new ForbiddenException(PERMISSION_DISABLED);
    }
    const gym = await this.prisma.gym.findUnique({
      where: { ownerId: user.id },
      select: { id: true },
    });
    if (!gym) {
      throw new ForbiddenException(PERMISSION_DISABLED);
    }
    const row = await this.prisma.gymFeaturePermission.findUnique({
      where: { gymId_permission: { gymId: gym.id, permission: feature } },
    });
    if (!row?.enabled) {
      throw new ForbiddenException(PERMISSION_DISABLED);
    }
    return true;
  }

  private async allowPermission(
    user: AuthenticatedUser,
    permission: string,
  ): Promise<boolean> {
    if (isGymFeaturePermission(permission)) {
      const role = await this.prisma.role.findUnique({
        where: { id: user.roleId },
        select: { name: true },
      });
      if (role?.name === ROLE_NAMES.gymStaff) {
        throw new ForbiddenException(PERMISSION_DISABLED);
      }
      if (role?.name === ROLE_NAMES.gymOwner) {
        const gym = await this.prisma.gym.findUnique({
          where: { ownerId: user.id },
          select: { id: true },
        });
        if (gym) {
          const feature = await this.prisma.gymFeaturePermission.findUnique({
            where: {
              gymId_permission: { gymId: gym.id, permission },
            },
          });
          if (!feature?.enabled) {
            throw new ForbiddenException(PERMISSION_DISABLED);
          }
          return true;
        }
      }
    }
    const row = await this.prisma.rolePermission.findFirst({
      where: {
        roleId: user.roleId,
        permission: { name: permission },
      },
    });
    if (!row?.enabled) {
      throw new ForbiddenException(PERMISSION_DISABLED);
    }
    return true;
  }
}

function readMemberRule(value: MemberAccess | MemberAccessRule): MemberAccessRule {
  if (typeof value === 'string') {
    return { access: value, feature: 'manage_members' };
  }
  return value;
}
