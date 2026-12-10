import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { readLogoStorage } from '../../gym/profile/public.js';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { apiSnapshot, errorSnapshot, serverSnapshot } from './operations-snapshot.js';
import {
  BACKUP_NOT_FOUND,
  RESTORE_NOT_FOUND,
  INCIDENT_CONFLICT,
  INCIDENT_NOT_FOUND,
  JOB_CATALOG,
  RESTORE_CONFLICT,
  parseBackup,
  parseClientLog,
  parseDeployment,
  parseIncident,
  parseRestore,
  queueSnapshot,
  redisSnapshot,
} from './operations-rules.js';

const RECENT = 20;

@Injectable()
export class OperationsService {
  constructor(private readonly prisma: PrismaService) {}

  async monitoring() {
    const [database, logs, jobs, storage, environment, security] = await Promise.all([
      this.database(),
      this.logs(),
      this.jobs(),
      this.storage(),
      this.environment(),
      this.security(),
    ]);
    return {
      api: apiSnapshot(),
      server: serverSnapshot(),
      database,
      redis: redisSnapshot(),
      logs,
      errors: { recent: logs.backend },
      jobs,
      queue: queueSnapshot(),
      storage,
      environment,
      security,
    };
  }

  environment() {
    return this.readEnvironment();
  }

  security() {
    return this.readSecurity();
  }

  async logs() {
    const frontend = await this.safe(() =>
      this.prisma.platformClientLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: RECENT,
        include: { actor: { select: { email: true } } },
      }),
    );
    return {
      backend: errorSnapshot().recent,
      frontend: (frontend ?? []).map((row) => ({
        id: row.id,
        level: row.level,
        message: row.message,
        path: row.path,
        createdAt: row.createdAt,
        actorEmail: row.actor.email,
      })),
    };
  }

  async createLog(actorId: string, body: object) {
    const values = parseClientLog(body);
    const row = await this.prisma.platformClientLog.create({
      data: { actorUserId: actorId, ...values },
    });
    return { id: row.id, level: row.level, message: row.message, path: row.path, createdAt: row.createdAt };
  }

  async jobs() {
    const runs = await this.safe(() =>
      this.prisma.platformJobRun.findMany({ orderBy: { finishedAt: 'desc' }, take: RECENT }),
    );
    return JOB_CATALOG.map((job) => ({
      ...job,
      lastRun: (runs ?? []).find((run) => run.code === job.code) ?? null,
    }));
  }

  async backups() {
    const rows = await this.prisma.platformBackup.findMany({
      orderBy: { createdAt: 'desc' },
      take: RECENT,
      include: { actor: { select: { email: true } } },
    });
    return { backups: rows.map(presentBackup) };
  }

  async createBackup(actorId: string, body: object) {
    const values = parseBackup(body);
    const row = await this.prisma.platformBackup.create({
      data: { actorUserId: actorId, ...values },
      include: { actor: { select: { email: true } } },
    });
    return presentBackup(row);
  }

  async restores() {
    const rows = await this.prisma.platformRestore.findMany({
      orderBy: { createdAt: 'desc' },
      take: RECENT,
      include: { actor: { select: { email: true } } },
    });
    return { restores: rows.map(presentRestore) };
  }

  async createRestore(actorId: string, body: object) {
    const values = parseRestore(body);
    const backup = await this.prisma.platformBackup.findUnique({ where: { id: values.backupId } });
    if (!backup) {
      throw new NotFoundException(BACKUP_NOT_FOUND);
    }
    const row = await this.prisma.platformRestore.create({
      data: {
        backupId: values.backupId,
        status: 'requested',
        note: values.note,
        actorUserId: actorId,
      },
      include: { actor: { select: { email: true } } },
    });
    return presentRestore(row);
  }

  rejectRestore(id: string) {
    return this.finishRestore(id, 'rejected');
  }

  completeRestore(id: string) {
    return this.finishRestore(id, 'completed');
  }

  async deployments() {
    const rows = await this.prisma.platformDeployment.findMany({
      orderBy: { deployedAt: 'desc' },
      take: RECENT,
      include: { actor: { select: { email: true } } },
    });
    return {
      deployments: rows.map((row) => ({
        id: row.id,
        environmentLabel: row.environmentLabel,
        version: row.version,
        note: row.note,
        deployedAt: row.deployedAt,
        actorEmail: row.actor.email,
        deployed: false,
      })),
    };
  }

  async createDeployment(actorId: string, body: object) {
    const values = parseDeployment(body);
    const row = await this.prisma.platformDeployment.create({
      data: { actorUserId: actorId, ...values },
      include: { actor: { select: { email: true } } },
    });
    return {
      id: row.id,
      environmentLabel: row.environmentLabel,
      version: row.version,
      note: row.note,
      deployedAt: row.deployedAt,
      actorEmail: row.actor.email,
      deployed: false,
    };
  }

  async incidents() {
    const rows = await this.prisma.platformIncident.findMany({
      orderBy: { openedAt: 'desc' },
      take: RECENT,
      include: { actor: { select: { email: true } } },
    });
    return { incidents: rows.map(presentIncident) };
  }

  async createIncident(actorId: string, body: object) {
    const values = parseIncident(body);
    const row = await this.prisma.platformIncident.create({
      data: { actorUserId: actorId, status: 'open', ...values },
      include: { actor: { select: { email: true } } },
    });
    return presentIncident(row);
  }

  async resolveIncident(id: string) {
    const row = await this.prisma.platformIncident.findUnique({ where: { id } });
    if (!row) {
      throw new NotFoundException(INCIDENT_NOT_FOUND);
    }
    if (row.status !== 'open') {
      throw new ConflictException(INCIDENT_CONFLICT);
    }
    const updated = await this.prisma.platformIncident.update({
      where: { id },
      data: { status: 'resolved', resolvedAt: new Date() },
      include: { actor: { select: { email: true } } },
    });
    return presentIncident(updated);
  }

  private async finishRestore(id: string, status: 'rejected' | 'completed') {
    const row = await this.prisma.platformRestore.findUnique({ where: { id } });
    if (!row) {
      throw new NotFoundException(RESTORE_NOT_FOUND);
    }
    if (row.status !== 'requested') {
      throw new ConflictException(RESTORE_CONFLICT);
    }
    const updated = await this.prisma.platformRestore.update({
      where: { id },
      data: { status },
      include: { actor: { select: { email: true } } },
    });
    return presentRestore(updated);
  }

  private async database() {
    try {
      const started = Date.now();
      await this.prisma.$queryRaw`SELECT 1`;
      const latencyMs = Date.now() - started;
      let connections: number | null = null;
      try {
        const rows = await this.prisma.$queryRaw<Array<{ connections: number }>>`
          SELECT count(*)::int AS connections
          FROM pg_stat_activity
          WHERE datname = current_database()
        `;
        const value = rows[0]?.connections;
        connections = typeof value === 'number' ? value : value == null ? null : Number(value);
      } catch {
        connections = null;
      }
      return { status: 'up' as const, latencyMs, connections };
    } catch {
      return { status: 'down' as const, latencyMs: null, connections: null };
    }
  }

  private async storage() {
    const files = await readLogoStorage();
    const settings = await this.safe(() =>
      this.prisma.platformSetting.findUnique({ where: { id: 'platform' } }),
    );
    return {
      driver: 'local' as const,
      bytes: files.bytes,
      fileCount: files.fileCount,
      maxUploadBytes: settings?.maxUploadBytes ?? 2_097_152,
    };
  }

  private async readEnvironment() {
    const settings = await this.safe(() =>
      this.prisma.platformSetting.findUnique({ where: { id: 'platform' } }),
    );
    return {
      environmentLabel: settings?.environmentLabel === 'staging' ? 'staging' : 'production',
      runtimeEnvironment: process.env.NODE_ENV || 'development',
    };
  }

  private async readSecurity() {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const where = { createdAt: { gte: since }, result: { not: 'success' as const } };
    const [counts, recent] = await Promise.all([
      this.prisma.userLogin.groupBy({ by: ['result'], where, _count: { _all: true } }),
      this.prisma.userLogin.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: RECENT,
        include: { user: { select: { email: true } } },
      }),
    ]);
    const countOf = (result: string) => counts.find((row) => row.result === result)?._count._all ?? 0;
    return {
      windowHours: 24,
      invalidCredentialCount: countOf('invalid_credentials'),
      disabledCount: countOf('disabled'),
      lockedCount: countOf('locked'),
      recent: recent.map((row) => ({
        createdAt: row.createdAt,
        result: row.result,
        email: row.user.email,
      })),
    };
  }

  private async safe<T>(read: () => Promise<T>): Promise<T | null> {
    try {
      return await read();
    } catch {
      return null;
    }
  }
}

function presentBackup(row: {
  id: string;
  label: string;
  status: string;
  note: string | null;
  createdAt: Date;
  actor: { email: string };
}) {
  return {
    id: row.id,
    label: row.label,
    status: row.status,
    note: row.note,
    createdAt: row.createdAt,
    actorEmail: row.actor.email,
  };
}

function presentRestore(row: {
  id: string;
  backupId: string;
  status: string;
  note: string | null;
  createdAt: Date;
  actor: { email: string };
}) {
  return {
    id: row.id,
    backupId: row.backupId,
    status: row.status,
    note: row.note,
    createdAt: row.createdAt,
    actorEmail: row.actor.email,
    executed: false,
  };
}

function presentIncident(row: {
  id: string;
  title: string;
  severity: string;
  status: string;
  summary: string;
  openedAt: Date;
  resolvedAt: Date | null;
  actor: { email: string };
}) {
  return {
    id: row.id,
    title: row.title,
    severity: row.severity,
    status: row.status,
    summary: row.summary,
    openedAt: row.openedAt,
    resolvedAt: row.resolvedAt,
    actorEmail: row.actor.email,
  };
}
