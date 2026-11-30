import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PERMISSIONS, type Permission } from '../../common/constants/permissions.js';
import { isUniqueViolation } from '../../infrastructure/database/prisma-error.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import {
  GROUP_NOT_FOUND,
  GROUP_VALUES_INVALID,
  PRIVILEGED_REQUIRED,
  ROLE_ASSIGNED,
  ROLE_CANNOT_CHANGE,
  ROLE_HAS_DEPENDENTS,
  ROLE_NAME_USED,
  ROLE_NOT_FOUND,
  ROLE_RANK_INVALID,
  ROLE_VALUES_INVALID,
  hierarchyIsValid,
  isBuiltInRole,
  isPrivilegedPermission,
  isRoleName,
} from './role-access.js';
import { RolesService } from './roles.service.js';

type RoleRow = {
  id: string;
  name: string;
  description: string | null;
  rank: number;
  parentRoleId: string | null;
  platformAccess: boolean;
  supportAccess: boolean;
  privileged: boolean;
};

@Injectable()
export class PlatformRolesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly roles: RolesService,
  ) {}

  async list() {
    const roles = await this.prisma.role.findMany({
      include: { permissions: { include: { permission: true } }, parent: true },
    });
    return {
      roles: roles
        .sort((left, right) => right.rank - left.rank || left.name.localeCompare(right.name))
        .map((role) => this.toView(role, role.parent?.name ?? null)),
    };
  }

  async create(actorId: string, body: object) {
    const values = parseCreate(body);
    const parent = await this.parentOf(values.parentRole);
    if (!hierarchyIsValid(values.rank, parent?.rank ?? null)) {
      throw new ConflictException(ROLE_RANK_INVALID);
    }
    try {
      const role = await this.prisma.role.create({
        data: {
          name: values.name,
          description: values.description,
          rank: values.rank,
          parentRoleId: parent?.id ?? null,
          platformAccess: values.platformAccess,
          supportAccess: values.supportAccess,
          privileged: values.privileged,
        },
      });
      const permissions = await this.prisma.permission.findMany({
        where: { name: { in: [...PERMISSIONS] } },
      });
      await this.prisma.rolePermission.createMany({
        data: permissions.map((permission) => ({
          roleId: role.id,
          permissionId: permission.id,
          enabled: false,
        })),
      });
      await this.audit(actorId, 'role', role.id, 'role_created', { name: role.name });
      return this.viewByName(role.name);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(ROLE_NAME_USED);
      }
      throw error;
    }
  }

  async update(actorId: string, name: string, body: object) {
    const role = await this.requireRole(name);
    const values = parseUpdate(body);
    if (isBuiltInRole(role.name)) {
      if (
        values.rank !== undefined ||
        values.parentRole !== undefined ||
        values.platformAccess !== undefined ||
        values.supportAccess !== undefined ||
        values.privileged !== undefined
      ) {
        throw new ConflictException(ROLE_CANNOT_CHANGE);
      }
    }
    const next = {
      rank: values.rank ?? role.rank,
      parentRole: values.parentRole === undefined ? undefined : values.parentRole,
      platformAccess: values.platformAccess ?? role.platformAccess,
      supportAccess: values.supportAccess ?? role.supportAccess,
      privileged: values.privileged ?? role.privileged,
    };
    if (next.supportAccess && next.privileged) {
      throw new BadRequestException(ROLE_VALUES_INVALID);
    }
    const parent =
      values.parentRole === undefined
        ? role.parentRoleId
          ? await this.prisma.role.findUnique({ where: { id: role.parentRoleId } })
          : null
        : await this.parentOf(values.parentRole);
    if (parent && (parent.id === role.id || (await this.isAncestor(role.id, parent.id)))) {
      throw new ConflictException(ROLE_RANK_INVALID);
    }
    if (!hierarchyIsValid(next.rank, parent?.rank ?? null)) {
      throw new ConflictException(ROLE_RANK_INVALID);
    }
    const children = await this.prisma.role.findMany({ where: { parentRoleId: role.id } });
    if (children.some((child) => !(next.rank > child.rank))) {
      throw new ConflictException(ROLE_RANK_INVALID);
    }
    if (values.privileged === false) {
      await this.assertNoPrivilegedGrants(role.id);
    }
    await this.prisma.role.update({
      where: { id: role.id },
      data: {
        description: values.description === undefined ? undefined : values.description,
        rank: next.rank,
        parentRoleId: parent?.id ?? null,
        platformAccess: next.platformAccess,
        supportAccess: next.supportAccess,
        privileged: next.privileged,
      },
    });
    await this.audit(actorId, 'role', role.id, 'role_updated', { name: role.name });
    return this.viewByName(role.name);
  }

  async remove(actorId: string, name: string) {
    const role = await this.requireRole(name);
    if (isBuiltInRole(role.name)) {
      throw new ConflictException(ROLE_CANNOT_CHANGE);
    }
    const [users, children] = await Promise.all([
      this.prisma.userAccount.count({ where: { roleId: role.id } }),
      this.prisma.role.count({ where: { parentRoleId: role.id } }),
    ]);
    if (users > 0) {
      throw new ConflictException(ROLE_ASSIGNED);
    }
    if (children > 0) {
      throw new ConflictException(ROLE_HAS_DEPENDENTS);
    }
    await this.audit(actorId, 'role', role.id, 'role_deleted', { name: role.name });
    await this.prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    await this.prisma.role.delete({ where: { id: role.id } });
    return { deleted: true };
  }

  async setPermission(actorId: string, name: string, body: object) {
    const role = await this.requireRole(name);
    const record = body as { permission?: unknown; state?: unknown };
    if (typeof record.permission !== 'string' || (record.state !== 'enabled' && record.state !== 'disabled')) {
      throw new BadRequestException(ROLE_VALUES_INVALID);
    }
    if (
      record.state === 'enabled' &&
      isPrivilegedPermission(record.permission) &&
      !role.privileged
    ) {
      throw new ConflictException(PRIVILEGED_REQUIRED);
    }
    const updated = await this.roles.setPermission(name, record.permission, record.state);
    await this.audit(actorId, 'role', role.id, 'role_permission_changed', {
      permission: record.permission,
      state: record.state,
    });
    return updated;
  }

  async applyGroup(actorId: string, name: string, code: string) {
    const role = await this.requireRole(name);
    const group = await this.requireGroup(code);
    const permissions = group.permissions.map((item) => item.permission.name);
    if (!role.privileged && permissions.some((permission) => isPrivilegedPermission(permission))) {
      throw new ConflictException(PRIVILEGED_REQUIRED);
    }
    for (const permission of permissions) {
      await this.roles.setPermission(name, permission, 'enabled');
    }
    await this.audit(actorId, 'role', role.id, 'role_group_applied', {
      group: group.code,
      permissions,
    });
    return this.viewByName(name);
  }

  async listGroups() {
    const groups = await this.prisma.permissionGroup.findMany({
      include: { permissions: { include: { permission: true } } },
      orderBy: { code: 'asc' },
    });
    return {
      groups: groups.map((group) => ({
        code: group.code,
        name: group.name,
        permissions: group.permissions.map((item) => item.permission.name).sort(),
      })),
    };
  }

  async updateGroup(actorId: string, code: string, permissions: unknown) {
    if (!Array.isArray(permissions) || permissions.some((name) => typeof name !== 'string')) {
      throw new BadRequestException(GROUP_VALUES_INVALID);
    }
    const names = [...new Set(permissions as string[])].sort();
    if (names.some((name) => !(PERMISSIONS as readonly string[]).includes(name))) {
      throw new BadRequestException(GROUP_VALUES_INVALID);
    }
    const group = await this.requireGroup(code);
    const rows = await this.prisma.permission.findMany({ where: { name: { in: names } } });
    await this.prisma.permissionGroupItem.deleteMany({ where: { groupId: group.id } });
    await this.prisma.permissionGroupItem.createMany({
      data: rows.map((permission) => ({ groupId: group.id, permissionId: permission.id })),
    });
    await this.audit(actorId, 'permission_group', group.id, 'permission_group_updated', {
      code: group.code,
      permissions: names,
    });
    return {
      code: group.code,
      name: group.name,
      permissions: names,
    };
  }

  async auditLog() {
    const rows = await this.prisma.auditLog.findMany({
      where: { targetType: { in: ['role', 'permission_group'] } },
      include: { actor: { select: { email: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 50,
    });
    return {
      entries: rows.map((row) => ({
        id: row.id,
        action: row.action,
        targetType: row.targetType,
        targetId: row.targetId,
        actorEmail: row.actor.email,
        detail: row.detail,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  private async viewByName(name: string) {
    const listed = await this.list();
    const role = listed.roles.find((item) => item.name === name);
    if (!role) {
      throw new NotFoundException(ROLE_NOT_FOUND);
    }
    return role;
  }

  private toView(
    role: RoleRow & { permissions: Array<{ enabled: boolean; permission: { name: string } }> },
    parentRole: string | null,
  ) {
    const permissions = {} as Record<Permission, 'enabled' | 'disabled'>;
    for (const name of PERMISSIONS) {
      const row = role.permissions.find((item) => item.permission.name === name);
      permissions[name] = row?.enabled ? 'enabled' : 'disabled';
    }
    return {
      name: role.name,
      description: role.description,
      rank: role.rank,
      parentRole,
      platformAccess: role.platformAccess,
      supportAccess: role.supportAccess,
      privileged: role.privileged,
      builtIn: isBuiltInRole(role.name),
      permissions,
    };
  }

  private async requireRole(name: string): Promise<RoleRow> {
    const role = await this.prisma.role.findUnique({ where: { name } });
    if (!role) {
      throw new NotFoundException(ROLE_NOT_FOUND);
    }
    return role;
  }

  private async parentOf(name: string | null): Promise<RoleRow | null> {
    if (name === null) {
      return null;
    }
    return this.requireRole(name);
  }

  private async requireGroup(code: string) {
    const group = await this.prisma.permissionGroup.findUnique({
      where: { code },
      include: { permissions: { include: { permission: true } } },
    });
    if (!group) {
      throw new NotFoundException(GROUP_NOT_FOUND);
    }
    return group;
  }

  private async assertNoPrivilegedGrants(roleId: string): Promise<void> {
    const grants = await this.prisma.rolePermission.findMany({
      where: { roleId, enabled: true },
      include: { permission: true },
    });
    if (grants.some((grant) => isPrivilegedPermission(grant.permission.name))) {
      throw new ConflictException(PRIVILEGED_REQUIRED);
    }
  }

  private async isAncestor(roleId: string, candidateId: string): Promise<boolean> {
    let current: string | null = candidateId;
    const seen = new Set<string>();
    while (current !== null) {
      if (current === roleId || seen.has(current)) {
        return current === roleId;
      }
      seen.add(current);
      const row: { parentRoleId: string | null } | null = await this.prisma.role.findUnique({
        where: { id: current },
        select: { parentRoleId: true },
      });
      current = row?.parentRoleId ?? null;
    }
    return false;
  }

  private async audit(
    actorId: string,
    targetType: 'role' | 'permission_group',
    targetId: string,
    action: string,
    detail: Record<string, string | string[]>,
  ): Promise<void> {
    await this.prisma.auditLog.create({
      data: { actorUserId: actorId, action, targetType, targetId, detail },
    });
  }
}

function parseCreate(body: object) {
  const record = body as Record<string, unknown>;
  if (
    !isRoleName(record.name) ||
    !isRank(record.rank) ||
    typeof record.platformAccess !== 'boolean' ||
    typeof record.supportAccess !== 'boolean' ||
    typeof record.privileged !== 'boolean' ||
    (record.supportAccess && record.privileged)
  ) {
    throw new BadRequestException(ROLE_VALUES_INVALID);
  }
  return {
    name: record.name,
    description: parseDescription(record.description),
    rank: record.rank,
    parentRole: parseParent(record.parentRole),
    platformAccess: record.platformAccess,
    supportAccess: record.supportAccess,
    privileged: record.privileged,
  };
}

function parseUpdate(body: object) {
  const record = body as Record<string, unknown>;
  const values: {
    description?: string | null;
    rank?: number;
    parentRole?: string | null;
    platformAccess?: boolean;
    supportAccess?: boolean;
    privileged?: boolean;
  } = {};
  if (record.description !== undefined) {
    values.description = parseDescription(record.description);
  }
  if (record.rank !== undefined) {
    if (!isRank(record.rank)) {
      throw new BadRequestException(ROLE_VALUES_INVALID);
    }
    values.rank = record.rank;
  }
  if (record.parentRole !== undefined) {
    values.parentRole = parseParent(record.parentRole);
  }
  for (const key of ['platformAccess', 'supportAccess', 'privileged'] as const) {
    if (record[key] !== undefined) {
      if (typeof record[key] !== 'boolean') {
        throw new BadRequestException(ROLE_VALUES_INVALID);
      }
      values[key] = record[key];
    }
  }
  if (Object.keys(values).length === 0) {
    throw new BadRequestException(ROLE_VALUES_INVALID);
  }
  return values;
}

function parseDescription(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string' || value.length < 1 || value.length > 200 || !/[^ ]/.test(value)) {
    throw new BadRequestException(ROLE_VALUES_INVALID);
  }
  return value;
}

function parseParent(value: unknown): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (!isRoleName(value)) {
    throw new BadRequestException(ROLE_VALUES_INVALID);
  }
  return value;
}

function isRank(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value);
}
