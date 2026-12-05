import { BadRequestException } from '@nestjs/common';

export const SELLER_VALUES_INVALID = 'Marketplace seller profile is not valid';
export const SELLER_NOT_AUTHORIZED = 'Payment profile must be authorized by the current gym owner';
export const QR_REQUIRED = 'UPI QR code is required';
export const QR_INVALID = 'UPI QR code must be an image';
export const QR_MUST_BE_TESTED = 'UPI QR code must be tested before activation';
export const QR_MISMATCH = 'QR code does not match the UPI ID';
export const PROFILE_INCOMPLETE = 'Marketplace seller profile is incomplete';
export const PROFILE_NOT_ACTIVE = 'UPI reservations require an active payment profile';
export const UPI_GUIDANCE =
  'Use a bank-approved merchant UPI ID or business account. Do not use a personal UPI ID for commercial collections.';

const UPI = /^[a-z0-9.\-_]{2,256}@[a-z]{2,64}$/;
const FORBIDDEN = ['upiPin', 'pin', 'otp', 'cardNumber', 'cvv', 'debitCard', 'accountNumber'];

export interface SellerFields {
  sellerDisplayName: string;
  businessName: string;
  contactNumber: string;
  address: string;
  upiId: string;
  beneficiaryName: string;
  paymentInstruction: string;
  pickupLocation: string;
  pickupTiming: string;
  returnPolicy: string;
  grievanceContact: string;
  fssaiLicense: string | null;
}

export type QrInspection = 'match' | 'mismatch' | 'unverified';

export function parseSellerFields(body: object): SellerFields & { authorize: boolean } {
  const record = asRecord(body);
  for (const key of FORBIDDEN) {
    if (record[key] !== undefined) {
      throw new BadRequestException(SELLER_VALUES_INVALID);
    }
  }
  return {
    sellerDisplayName: parseText(record.sellerDisplayName, 120),
    businessName: parseText(record.businessName, 120),
    contactNumber: parseContact(record.contactNumber),
    address: parseText(record.address, 300),
    upiId: parseUpi(record.upiId),
    beneficiaryName: parseText(record.beneficiaryName, 120),
    paymentInstruction: parseText(record.paymentInstruction, 500),
    pickupLocation: parseText(record.pickupLocation, 200),
    pickupTiming: parseText(record.pickupTiming, 120),
    returnPolicy: parseText(record.returnPolicy, 1000),
    grievanceContact: parseText(record.grievanceContact, 120),
    fssaiLicense: record.fssaiLicense === undefined || record.fssaiLicense === null || record.fssaiLicense === ''
      ? null
      : parseLicense(record.fssaiLicense),
    authorize: record.authorize === true,
  };
}

export function parseUpi(value: unknown): string {
  if (typeof value !== 'string' || !UPI.test(value.trim().toLowerCase())) {
    throw new BadRequestException(SELLER_VALUES_INVALID);
  }
  return value.trim().toLowerCase();
}

export function parseOptionalUpi(body: object): string | undefined {
  const value = asRecord(body).paidToUpi;
  if (value === undefined) {
    return undefined;
  }
  return parseUpi(value);
}

export function parsePaymentMethod(body: object): 'recorded' | 'upi' {
  const value = asRecord(body).paymentMethod;
  if (value === undefined || value === 'recorded') {
    return 'recorded';
  }
  if (value === 'upi') {
    return 'upi';
  }
  throw new BadRequestException(SELLER_VALUES_INVALID);
}

export function parseQrTest(body: object): { confirmScan: boolean; confirmQrMismatch: boolean; authorize: boolean } {
  const record = asRecord(body);
  if (record.confirmScan !== true) {
    throw new BadRequestException(SELLER_VALUES_INVALID);
  }
  if (record.confirmQrMismatch !== undefined && typeof record.confirmQrMismatch !== 'boolean') {
    throw new BadRequestException(SELLER_VALUES_INVALID);
  }
  return {
    confirmScan: true,
    confirmQrMismatch: record.confirmQrMismatch === true,
    authorize: record.authorize === true,
  };
}

export function inspectQr(bytes: Buffer, upiId: string): QrInspection {
  const text = bytes.toString('latin1');
  const found = new Set<string>();
  for (const match of text.matchAll(/[?&]pa=([^&\s#]+)/gi)) {
    const value = safeDecode(match[1] ?? '');
    if (UPI.test(value)) {
      found.add(value);
    }
  }
  if (text.toLowerCase().includes(upiId.toLowerCase())) {
    found.add(upiId.toLowerCase());
  }
  if (found.size === 0) {
    return 'unverified';
  }
  return found.has(upiId.toLowerCase()) ? 'match' : 'mismatch';
}

export function qrTestAccepted(result: QrInspection, confirmQrMismatch: boolean): boolean {
  return result !== 'mismatch' || confirmQrMismatch;
}

export function paymentFieldsChanged(
  current: Pick<SellerFields, 'upiId' | 'beneficiaryName' | 'paymentInstruction'>,
  next: Pick<SellerFields, 'upiId' | 'beneficiaryName' | 'paymentInstruction'>,
): boolean {
  return (
    current.upiId !== next.upiId ||
    current.beneficiaryName !== next.beneficiaryName ||
    current.paymentInstruction !== next.paymentInstruction
  );
}

function parseContact(value: unknown): string {
  if (typeof value !== 'string') {
    throw new BadRequestException(SELLER_VALUES_INVALID);
  }
  const trimmed = value.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (trimmed.length < 8 || trimmed.length > 20 || digits.length < 8 || !/^[0-9+\-() ]+$/.test(trimmed)) {
    throw new BadRequestException(SELLER_VALUES_INVALID);
  }
  return trimmed;
}

function parseText(value: unknown, max: number): string {
  if (typeof value !== 'string') {
    throw new BadRequestException(SELLER_VALUES_INVALID);
  }
  const trimmed = value.trim();
  if (trimmed.length < 1 || trimmed.length > max) {
    throw new BadRequestException(SELLER_VALUES_INVALID);
  }
  return trimmed;
}

function parseLicense(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9]{8,20}$/.test(value.trim())) {
    throw new BadRequestException(SELLER_VALUES_INVALID);
  }
  return value.trim().toUpperCase();
}

function asRecord(body: object): Record<string, unknown> {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestException(SELLER_VALUES_INVALID);
  }
  return body as Record<string, unknown>;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value).trim().toLowerCase();
  } catch {
    return value.trim().toLowerCase();
  }
}
