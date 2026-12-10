import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

export const QR_DIRECTORY = join(process.cwd(), 'storage', 'marketplace-qr');
export const PROOF_DIRECTORY = join(process.cwd(), 'storage', 'marketplace-payment-proofs');
export const MAX_SELLER_IMAGE_BYTES = 2_000_000;
export const MAX_PAYMENT_PROOF_BYTES = 5_000_000;

const TYPES = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
} as const;

type ImageType = keyof typeof TYPES;

export interface SellerImageFile {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

export function sellerImage(file: SellerImageFile | undefined): { extension: string; contentType: ImageType } | undefined {
  return imageOf(file, MAX_SELLER_IMAGE_BYTES);
}

export function paymentProofImage(
  file: SellerImageFile | undefined,
): { extension: string; contentType: ImageType } | undefined {
  return imageOf(file, MAX_PAYMENT_PROOF_BYTES);
}

export async function writeQrImage(extension: string, bytes: Buffer): Promise<string> {
  return writePrivate(QR_DIRECTORY, extension, bytes);
}

export async function writePaymentProof(extension: string, bytes: Buffer): Promise<string> {
  return writePrivate(PROOF_DIRECTORY, extension, bytes);
}

export async function writeMarketplaceImage(directory: string, extension: string, bytes: Buffer): Promise<string> {
  return writePrivate(directory, extension, bytes);
}

export async function readMarketplaceImage(directory: string, storedName: string): Promise<Buffer> {
  return readFile(join(directory, safeName(storedName)));
}

export async function readQrImage(storedName: string): Promise<Buffer> {
  return readFile(join(QR_DIRECTORY, safeName(storedName)));
}

export async function readPaymentProof(storedName: string): Promise<Buffer> {
  return readFile(join(PROOF_DIRECTORY, safeName(storedName)));
}

async function writePrivate(directory: string, extension: string, bytes: Buffer): Promise<string> {
  await mkdir(directory, { recursive: true });
  const storedName = `${randomUUID()}${extension}`;
  await writeFile(join(directory, storedName), bytes);
  return storedName;
}

function safeName(storedName: string): string {
  if (!/^[0-9a-f-]{36}\.(png|jpg|webp)$/i.test(storedName)) {
    throw new Error('Invalid stored file name');
  }
  return storedName;
}

function imageOf(
  file: SellerImageFile | undefined,
  maxBytes: number,
): { extension: string; contentType: ImageType } | undefined {
  if (!file || file.size < 1 || file.size > maxBytes) {
    return undefined;
  }
  const contentType = file.mimetype as ImageType;
  const extension = TYPES[contentType];
  if (!extension || !matches(file.buffer, contentType)) {
    return undefined;
  }
  return { extension, contentType };
}

function matches(bytes: Buffer, type: ImageType): boolean {
  if (type === 'image/png') {
    return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (type === 'image/jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  return bytes.length >= 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP';
}
