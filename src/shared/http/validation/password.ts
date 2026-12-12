import { readFileSync } from 'node:fs';

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;
export const PASSWORD_TOO_SHORT = 'Password must be at least 10 characters';
export const PASSWORD_TOO_COMMON = 'Password is too common';

/** Type and maximum length only. Existing callers keep their own message for this check. */
export function isAcceptedRegistrationPassword(
  value: unknown,
): value is string {
  return (
    typeof value === 'string' &&
    value.length >= 1 &&
    value.length <= PASSWORD_MAX_LENGTH
  );
}

export function isSignInPassword(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

let commonPasswords: ReadonlySet<string> | undefined;

/** The bundled list (assets/common-passwords.txt), lower-cased, loaded once. */
export function commonPasswordList(): ReadonlySet<string> {
  commonPasswords ??= new Set(
    readFileSync(
      new URL('./assets/common-passwords.txt', import.meta.url),
      'utf8',
    )
      .split('\n')
      .map((line) => line.replace(/\r$/, '').toLowerCase())
      .filter((line) => line.length > 0),
  );
  return commonPasswords;
}

/**
 * The policy for a password being set: register, admin owner creation, staff
 * create and update, and password reset (BE-P0-02, NIST 800-63B). No trimming
 * and no composition rules. Existing passwords are never re-checked.
 *
 * Call after isAcceptedRegistrationPassword. Returns the error message, or
 * null when the password is allowed. `email` adds a context check: the
 * password may not equal the email address or its local part (ASCII case is
 * ignored).
 */
export function passwordPolicyError(
  password: string,
  email?: string,
): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return PASSWORD_TOO_SHORT;
  }
  const folded = password.toLowerCase();
  if (commonPasswordList().has(folded)) {
    return PASSWORD_TOO_COMMON;
  }
  if (email !== undefined) {
    const address = email.toLowerCase();
    const at = address.lastIndexOf('@');
    const local = at > 0 ? address.slice(0, at) : address;
    if (folded === address || folded === local) {
      return PASSWORD_TOO_COMMON;
    }
  }
  return null;
}
