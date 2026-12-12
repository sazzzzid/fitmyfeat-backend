import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../../../shared/http/authenticated-user.interface.js';
import { PrismaService } from '../../../infrastructure/persistence/prisma/prisma.service.js';
import { readAccessCookie } from '../access-cookie.js';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface AccessTokenPayload {
  sub?: unknown;
  sid?: unknown;
  iat?: unknown;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        ExtractJwt.fromAuthHeaderAsBearerToken(),
        (request: Request) => readAccessCookie(request.headers.cookie),
      ]),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('jwtSecret') ?? '',
      algorithms: ['HS256'],
    });
  }

  async validate(payload: AccessTokenPayload): Promise<AuthenticatedUser> {
    if (typeof payload.sub !== 'string' || payload.sub.length === 0) {
      throw new UnauthorizedException('Authenticated_Session is required');
    }
    const user = await this.prisma.userAccount.findUnique({
      where: { id: payload.sub },
    });
    if (!user || user.disabledAt || user.lockedAt) {
      throw new UnauthorizedException('Authenticated_Session is required');
    }
    // Every token carries a session id (BE-P0-05). AuthService.signIn is the
    // only signer and has always set sid since sessions were added, and the
    // 60-minute lifetime means no older token is still valid.
    if (typeof payload.sid !== 'string' || !UUID.test(payload.sid)) {
      throw new UnauthorizedException('Authenticated_Session is required');
    }
    const session = await this.prisma.userSession.findUnique({
      where: { id: payload.sid },
    });
    if (!session || session.userId !== user.id || session.revokedAt) {
      throw new UnauthorizedException('Authenticated_Session is required');
    }
    const minutes = await this.sessionMinutes();
    if (
      minutes !== null &&
      session.createdAt.getTime() + minutes * 60_000 <= Date.now()
    ) {
      throw new UnauthorizedException('Authenticated_Session is required');
    }
    if (await this.passwordChangedAfter(user.id, payload.iat)) {
      throw new UnauthorizedException('Authenticated_Session is required');
    }
    return { id: user.id, email: user.email, roleId: user.roleId };
  }

  private async sessionMinutes(): Promise<number | null> {
    const table = this.prisma.platformSetting;
    if (!table || typeof table.findUnique !== 'function') {
      return null;
    }
    try {
      const row = await table.findUnique({
        where: { id: 'platform' },
        select: { sessionMinutes: true },
      });
      return row?.sessionMinutes ?? null;
    } catch {
      return null;
    }
  }

  private async passwordChangedAfter(
    userId: string,
    issuedAt: unknown,
  ): Promise<boolean> {
    if (typeof issuedAt !== 'number') {
      const rows = await this.prisma.$queryRaw<Array<{ changed: boolean }>>`
        SELECT password_changed_at IS NOT NULL AS changed
        FROM user_accounts
        WHERE id = ${userId}::uuid
      `;
      return rows[0]?.changed === true;
    }
    const rows = await this.prisma.$queryRaw<Array<{ stale: boolean }>>`
      SELECT password_changed_at >= to_timestamp(${issuedAt} + 1) AS stale
      FROM user_accounts
      WHERE id = ${userId}::uuid
    `;
    return rows[0]?.stale === true;
  }
}
