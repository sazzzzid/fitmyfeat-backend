import { BadRequestException } from '@nestjs/common';

export const STAFF_RECORD_INVALID = 'Staff values are not valid';

export function parseProfile(body: object): { phone?: string | null; bio?: string | null } {
  const record = body as Record<string, unknown>;
  const values: { phone?: string | null; bio?: string | null } = {};
  if (record.phone !== undefined) {
    values.phone = record.phone === null ? null : text(record.phone, 40);
  }
  if (record.bio !== undefined) {
    values.bio = record.bio === null ? null : text(record.bio, 500);
  }
  if (Object.keys(values).length === 0) {
    throw invalid();
  }
  return values;
}

function text(value: unknown, max: number): string {
  if (typeof value !== 'string' || value.length < 1 || value.length > max || !/\S/.test(value)) {
    throw invalid();
  }
  return value;
}

function invalid(): BadRequestException {
  return new BadRequestException(STAFF_RECORD_INVALID);
}
