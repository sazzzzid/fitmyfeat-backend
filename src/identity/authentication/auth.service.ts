import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcrypt';
import {
  GYM_FEATURE_PERMISSIONS,
  isGymFeaturePermission,
  PERMISSIONS,
  type Permission,
} from '../../platform/access-control/public.js';
import { ROLE_NAMES } from '../../platform/access-control/public.js';
import type { AuthenticatedUser } from '../../shared/http/authenticated-user.interface.js';
import { classifyEmail } from '../../shared/http/validation/email-address.js';
import {
  isAcceptedRegistrationPassword,
  isSignInPassword,
} from '../../shared/http/validation/password.js';
import { isUniqueViolation } from '../../infrastructure/persistence/prisma/prisma-error.js';
import { PrismaService } from '../../infrastructure/persistence/prisma/prisma.service.js';
import { logSecurityEvent } from '../../infrastructure/telemetry/security-events.js';
import { REGISTRATION_CLOSED } from '../../platform/settings/public.js';
import { PasswordResetMailer } from './password-reset-mailer.js';

const FORGOT_PASSWORD_MESSAGE =
  'If an account exists for that Email_Address, a reset link was sent';
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

let dummyHash: string | undefined;

async function dummyPasswordHash(): Promise<string> {
  dummyHash ??= await bcrypt.hash('dummy-password', 12);
  return dummyHash;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly mail: PasswordResetMailer,
    private readonly config: ConfigService,
  ) {}

  private async registrationOpen(): Promise<boolean> {
    const table = this.prisma.platformSetting;
    if (!table || typeof table.findUnique !== 'function') {
      return true;
    }
    try {
      const row = await table.findUnique({
        where: { id: 'platform' },
        select: { allowRegistration: true },
      });
      return row?.allowRegistration !== false;
    } catch {
      return true;
    }
  }

  async register(
    emailInput: unknown,
    password: unknown,
  ): Promise<{ email: string; role: typeof ROLE_NAMES.gymOwner }> {
    const email = classifyEmail(emailInput);
    if (email.status === 'required') {
      throw new BadRequestException('Email_Address is required');
    }
    if (email.status === 'invalid') {
      throw new BadRequestException('Email_Address is not valid');
    }
    if (!isAcceptedRegistrationPassword(password)) {
      throw new BadRequestException('Password is not accepted');
    }
    if (!(await this.registrationOpen())) {
      throw new ForbiddenException(REGISTRATION_CLOSED);
    }
    const role = await this.prisma.role.findUnique({
      where: { name: ROLE_NAMES.gymOwner },
    });
    if (!role) {
      throw new Error('Gym_Owner role is not seeded');
    }
    const passwordHash = await bcrypt.hash(password, 12);
    try {
      const user = await this.prisma.userAccount.create({
        data: {
          email: email.email,
          emailKey: email.emailKey,
          passwordHash,
          roleId: role.id,
        },
      });
      return { email: user.email, role: ROLE_NAMES.gymOwner };
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Email_Address is already used');
      }
      throw error;
    }
  }

  async signIn(
    emailInput: unknown,
    password: unknown,
  ): Promise<{ accessToken: string }> {
    const email = classifyEmail(emailInput);
    if (email.status !== 'valid' || !isSignInPassword(password)) {
      throw new BadRequestException('Sign-in input is invalid');
    }
    const user = await this.prisma.userAccount.findUnique({
      where: { emailKey: email.emailKey },
    });
    const hash = user?.passwordHash ?? (await dummyPasswordHash());
    const matches = await bcrypt.compare(password, hash);
    if (!user || !matches) {
      if (user) {
        await this.recordLogin(user.id, 'invalid_credentials');
      }
      throw new UnauthorizedException(
        'Email_Address and password do not match a User_Account',
      );
    }
    if (user.disabledAt) {
      await this.recordLogin(user.id, 'disabled');
      throw new ForbiddenException('Account is disabled');
    }
    if (user.lockedAt) {
      await this.recordLogin(user.id, 'locked');
      throw new ForbiddenException('Account is locked');
    }
    const staff = await this.prisma.staffMember.findUnique({
      where: { userId: user.id },
    });
    if (staff?.disabledAt) {
      throw new ForbiddenException('Staff account is disabled');
    }
    const session = await this.prisma.userSession.create({
      data: { userId: user.id },
      select: { id: true },
    });
    await this.recordLogin(user.id, 'success');
    const accessToken = await this.jwt.signAsync({
      sub: user.id,
      sid: session.id,
    });
    return { accessToken };
  }

  /**
   * The sign-in response body. The token always goes in the cookie. It is
   * also in the body until RETURN_ACCESS_TOKEN_IN_BODY=false (BE-P0-05).
   */
  signInBody(accessToken: string): { accessToken?: string } {
    return this.config.get<boolean>('returnAccessTokenInBody') === false
      ? {}
      : { accessToken };
  }

  /**
   * Revokes the session of every validly signed token the request carried.
   * Expired tokens still count, so a copied token's session ends too. Never
   * throws: sign-out is idempotent and always clears the cookie.
   */
  async signOut(tokens: readonly string[]): Promise<void> {
    for (const token of tokens) {
      let payload: { sub?: unknown; sid?: unknown };
      try {
        payload = await this.jwt.verifyAsync(token, {
          algorithms: ['HS256'],
          ignoreExpiration: true,
        });
      } catch {
        continue;
      }
      if (
        typeof payload.sub !== 'string' ||
        typeof payload.sid !== 'string' ||
        !UUID.test(payload.sub) ||
        !UUID.test(payload.sid)
      ) {
        continue;
      }
      const revoked = await this.prisma.userSession.updateMany({
        where: { id: payload.sid, userId: payload.sub, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (revoked.count > 0) {
        logSecurityEvent('session_signed_out', {
          actorUserId: payload.sub,
          sessionId: payload.sid,
        });
      }
    }
  }

  async forgotPassword(emailInput: unknown): Promise<{ message: string }> {
    const email = classifyEmail(emailInput);
    if (email.status === 'required') {
      throw new BadRequestException('Email_Address is required');
    }
    if (email.status === 'invalid') {
      throw new BadRequestException('Email_Address is not valid');
    }
    const user = await this.prisma.userAccount.findUnique({
      where: { emailKey: email.emailKey },
    });
    if (!user || (await this.resetIsOpen(user.id))) {
      return { message: FORGOT_PASSWORD_MESSAGE };
    }
    const token = randomBytes(32).toString('base64url');
    await this.prisma.$executeRaw`
      UPDATE user_accounts
      SET password_reset_token_hash = ${this.hashResetToken(token)},
          password_reset_expires_at = now() + interval '30 minutes'
      WHERE id = ${user.id}::uuid
    `;
    try {
      await this.mail.send(user.email, this.resetUrl(token));
    } catch {
      await this.prisma.userAccount.update({
        where: { id: user.id },
        data: {
          passwordResetTokenHash: null,
          passwordResetExpiresAt: null,
        },
      });
      throw new InternalServerErrorException(
        'Password reset email could not be sent',
      );
    }
    return { message: FORGOT_PASSWORD_MESSAGE };
  }

  async resetPassword(
    token: unknown,
    password: unknown,
  ): Promise<{ message: string }> {
    if (!isAcceptedRegistrationPassword(password)) {
      throw new BadRequestException('Password is not accepted');
    }
    if (typeof token !== 'string' || token.length === 0) {
      throw new BadRequestException('Password reset is not valid');
    }
    const passwordHash = await bcrypt.hash(password, 12);
    const updated = await this.prisma.$executeRaw`
      UPDATE user_accounts
      SET password_hash = ${passwordHash},
          password_reset_token_hash = NULL,
          password_reset_expires_at = NULL,
          password_changed_at = now(),
          locked_at = NULL
      WHERE password_reset_token_hash = ${this.hashResetToken(token)}
        AND password_reset_expires_at > now()
    `;
    if (updated !== 1) {
      throw new BadRequestException('Password reset is not valid');
    }
    await this.prisma.$executeRaw`
      UPDATE user_sessions
      SET revoked_at = now()
      WHERE revoked_at IS NULL
        AND user_id IN (
          SELECT id FROM user_accounts
          WHERE password_hash = ${passwordHash}
            AND password_reset_token_hash IS NULL
            AND password_changed_at > now() - interval '1 minute'
        )
    `;
    return { message: 'Password was reset' };
  }

  private async recordLogin(
    userId: string,
    result: 'success' | 'invalid_credentials' | 'disabled' | 'locked',
  ): Promise<void> {
    await this.prisma.userLogin.create({ data: { userId, result } });
  }

  private async resetIsOpen(userId: string): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<Array<{ open: boolean }>>`
      SELECT password_reset_expires_at > now() AS open
      FROM user_accounts
      WHERE id = ${userId}::uuid
    `;
    return rows[0]?.open === true;
  }

  private hashResetToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private resetUrl(token: string): string {
    const origin = (this.config.get<string>('frontendOrigin') ?? '').replace(
      /\/$/,
      '',
    );
    return `${origin}/reset-password?token=${encodeURIComponent(token)}`;
  }

  async currentUser(user: AuthenticatedUser): Promise<{
    id: string;
    email: string;
    role: string;
    permissions: Array<Permission | (typeof GYM_FEATURE_PERMISSIONS)[number]>;
    staff?: {
      gymId: string;
      title: string;
      template: string;
      view: boolean;
      create: boolean;
      manage: boolean;
      disabled: boolean;
    };
  }> {
    const account = await this.prisma.userAccount.findUnique({
      where: { id: user.id },
      select: {
        id: true,
        email: true,
        role: {
          select: {
            name: true,
            permissions: {
              where: { enabled: true },
              select: { permission: { select: { name: true } } },
            },
          },
        },
        staffMember: {
          select: {
            gymId: true,
            title: true,
            canView: true,
            canCreate: true,
            canManage: true,
            disabledAt: true,
            template: { select: { name: true } },
          },
        },
        gym: {
          select: {
            featurePermissions: {
              where: { enabled: true },
              select: { permission: true },
            },
          },
        },
      },
    });
    if (!account) {
      throw new UnauthorizedException('Authenticated_Session is required');
    }
    const enabled = new Set(
      account.role.permissions.map((row) => row.permission.name),
    );
    const gymEnabled = new Set(
      account.gym?.featurePermissions.map((row) => row.permission) ?? [],
    );
    const permissions = effectivePermissions(
      account.role.name,
      account.gym !== null && account.gym !== undefined,
      enabled,
      gymEnabled,
    );
    const body = {
      id: account.id,
      email: account.email,
      role: account.role.name,
      permissions,
    };
    if (!account.staffMember) {
      return body;
    }
    return {
      ...body,
      staff: {
        gymId: account.staffMember.gymId,
        title: account.staffMember.title,
        template: account.staffMember.template.name,
        view: account.staffMember.canView,
        create: account.staffMember.canCreate,
        manage: account.staffMember.canManage,
        disabled: account.staffMember.disabledAt !== null,
      },
    };
  }
}

function effectivePermissions(
  roleName: string,
  hasGym: boolean,
  roleEnabled: Set<string>,
  gymEnabled: Set<string>,
): Array<Permission | (typeof GYM_FEATURE_PERMISSIONS)[number]> {
  if (roleName === ROLE_NAMES.gymOwner && hasGym) {
    const roleNames = PERMISSIONS.filter((name) =>
      isGymFeaturePermission(name)
        ? gymEnabled.has(name)
        : roleEnabled.has(name),
    );
    const gymOnly = GYM_FEATURE_PERMISSIONS.filter(
      (name) =>
        !(PERMISSIONS as readonly string[]).includes(name) &&
        gymEnabled.has(name),
    );
    return [...roleNames, ...gymOnly];
  }
  if (roleName === ROLE_NAMES.gymOwner) {
    return PERMISSIONS.filter(
      (name) => roleEnabled.has(name) && !isGymFeaturePermission(name),
    );
  }
  return PERMISSIONS.filter((name) => roleEnabled.has(name));
}
