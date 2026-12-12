export interface AppConfiguration {
  port: number;
  databaseUrl: string | undefined;
  jwtSecret: string | undefined;
  superAdminEmail: string | undefined;
  superAdminPassword: string | undefined;
  frontendOrigin: string;
  resendApiKey: string | undefined;
  mailFrom: string | undefined;
  commissionPercent: number;
  /** BE-P0-05 step A. Default true; set false once the frontend reads only the cookie. */
  returnAccessTokenInBody: boolean;
}

export default function configuration(): AppConfiguration {
  const port = Number(process.env.PORT ?? 3000);

  return {
    port: Number.isInteger(port) && port > 0 ? port : 3000,
    databaseUrl: process.env.DATABASE_URL,
    jwtSecret: process.env.JWT_SECRET,
    superAdminEmail: process.env.SUPER_ADMIN_EMAIL,
    superAdminPassword: process.env.SUPER_ADMIN_PASSWORD,
    frontendOrigin: process.env.FRONTEND_ORIGIN || 'http://localhost:3001',
    resendApiKey: process.env.RESEND_API_KEY,
    mailFrom: process.env.MAIL_FROM,
    commissionPercent: readCommissionPercent(process.env.COMMISSION_PERCENT),
    returnAccessTokenInBody: readBoolean(
      'RETURN_ACCESS_TOKEN_IN_BODY',
      process.env.RETURN_ACCESS_TOKEN_IN_BODY,
      true,
    ),
  };
}

function readCommissionPercent(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') {
    return 0;
  }
  if (!/^(?:0|[1-9]\d?|100)$/.test(raw)) {
    throw new Error('COMMISSION_PERCENT is not a whole number from 0 to 100');
  }
  return Number(raw);
}

function readBoolean(
  name: string,
  raw: string | undefined,
  fallback: boolean,
): boolean {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const value = raw.trim().toLowerCase();
  if (value === 'true') {
    return true;
  }
  if (value === 'false') {
    return false;
  }
  throw new Error(`${name} must be true or false`);
}
