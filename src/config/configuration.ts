export interface AuthThrottleConfiguration {
  /** Sign-in attempts per client IP per 15 minutes. */
  signInPerIp: number;
  /** Failed sign-ins per email key per 15 minutes. */
  signInFailuresPerEmail: number;
  /** Forgot-password requests per client IP per hour. */
  forgotPasswordPerIp: number;
  /** Registrations per client IP per hour. */
  registerPerIp: number;
  /** Reset-password attempts per client IP per hour. */
  resetPasswordPerIp: number;
  /** Consecutive failed sign-ins that set a temporary lock. */
  lockoutThreshold: number;
  /** Length of that temporary lock. */
  lockoutMinutes: number;
}

/** Express `trust proxy`: false, true, a hop count, or a preset/IP/CIDR list. */
export type TrustProxySetting = boolean | number | string;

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
  /** BE-P0-02. Default false. Production behind a proxy must set it (for example 1 or loopback). */
  trustProxy: TrustProxySetting;
  authThrottle: AuthThrottleConfiguration;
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
    trustProxy: readTrustProxy(process.env.TRUST_PROXY),
    authThrottle: {
      signInPerIp: readLimit('AUTH_SIGN_IN_PER_IP', 20),
      signInFailuresPerEmail: readLimit('AUTH_SIGN_IN_FAILURES_PER_EMAIL', 5),
      forgotPasswordPerIp: readLimit('AUTH_FORGOT_PASSWORD_PER_IP', 5),
      registerPerIp: readLimit('AUTH_REGISTER_PER_IP', 10),
      resetPasswordPerIp: readLimit('AUTH_RESET_PASSWORD_PER_IP', 10),
      lockoutThreshold: readLimit('AUTH_LOCKOUT_THRESHOLD', 10),
      lockoutMinutes: readLimit('AUTH_LOCKOUT_MINUTES', 15),
    },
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

function readLimit(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  if (!/^[1-9][0-9]{0,6}$/.test(raw.trim())) {
    throw new Error(`${name} must be a whole number from 1 to 9999999`);
  }
  return Number(raw.trim());
}

const TRUST_PROXY_LIST = /^[A-Za-z0-9.:/]+(?:\s*,\s*[A-Za-z0-9.:/]+)*$/;

function readTrustProxy(raw: string | undefined): TrustProxySetting {
  if (raw === undefined || raw.trim() === '') {
    return false;
  }
  const value = raw.trim();
  if (value.toLowerCase() === 'false') {
    return false;
  }
  if (value.toLowerCase() === 'true') {
    return true;
  }
  if (/^[0-9]{1,2}$/.test(value)) {
    return Number(value);
  }
  if (TRUST_PROXY_LIST.test(value)) {
    return value;
  }
  throw new Error(
    'TRUST_PROXY must be true, false, a hop count, or a list of presets, IPs, or CIDRs',
  );
}
