import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const MEMBER_DOCUMENT_DIRECTORY = join(process.cwd(), 'storage', 'member-documents');
export const MAX_DOCUMENT_BYTES = 2_000_000;

const TYPES = {
  'application/pdf': '.pdf',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
} as const;

type DocumentType = keyof typeof TYPES;

export interface DocumentFile {
  buffer: Buffer;
  mimetype: string;
  size: number;
  originalname?: string;
}

export function documentFile(file: DocumentFile | undefined): { extension: string; contentType: DocumentType; fileName: string } | undefined {
  if (!file || file.size < 1 || file.size > MAX_DOCUMENT_BYTES) {
    return undefined;
  }
  const contentType = file.mimetype as DocumentType;
  const extension = TYPES[contentType];
  if (!extension || !matches(file.buffer, contentType)) {
    return undefined;
  }
  return { extension, contentType, fileName: safeName(file.originalname, extension) };
}

export async function writeMemberDocument(id: string, extension: string, bytes: Buffer): Promise<string> {
  await mkdir(MEMBER_DOCUMENT_DIRECTORY, { recursive: true });
  const storedName = `${id}${extension}`;
  await writeFile(join(MEMBER_DOCUMENT_DIRECTORY, storedName), bytes);
  return storedName;
}

export async function removeMemberDocument(storedName: string): Promise<void> {
  if (!/^[0-9a-f-]{36}\.(pdf|png|jpg|webp)$/.test(storedName)) {
    return;
  }
  await rm(join(MEMBER_DOCUMENT_DIRECTORY, storedName), { force: true });
}

export function documentPath(storedName: string): string {
  return join(MEMBER_DOCUMENT_DIRECTORY, storedName);
}

function safeName(name: string | undefined, extension: string): string {
  const base = (name ?? 'document').replace(/\.[^.]+$/, '').replace(/[^\w .,&-]/g, '').trim();
  const clipped = (base.length > 0 ? base : 'document').slice(0, 80 - extension.length);
  return `${clipped}${extension}`;
}

function matches(bytes: Buffer, type: DocumentType): boolean {
  if (type === 'application/pdf') {
    return bytes.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (type === 'image/png') {
    return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (type === 'image/jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  return bytes.length >= 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP';
}
