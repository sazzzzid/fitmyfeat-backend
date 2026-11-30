import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const EXERCISE_MEDIA_DIRECTORY = join(process.cwd(), 'storage', 'exercise-media');

const TYPES = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
} as const;

type MediaType = keyof typeof TYPES;

export interface MediaFile {
  buffer: Buffer;
  mimetype: string;
  size: number;
  originalname?: string;
}

export function exerciseMedia(file: MediaFile | undefined): { extension: string; contentType: MediaType; fileName: string } | undefined {
  if (!file || file.size < 1 || file.size > 2_000_000) {
    return undefined;
  }
  const contentType = file.mimetype as MediaType;
  const extension = TYPES[contentType];
  if (!extension || !matches(file.buffer, contentType)) {
    return undefined;
  }
  const base = (file.originalname ?? 'exercise').replace(/\.[^.]+$/, '').replace(/[^\w .,&-]/g, '').trim();
  const clipped = (base.length > 0 ? base : 'exercise').slice(0, 80 - extension.length);
  return { extension, contentType, fileName: `${clipped}${extension}` };
}

export async function writeExerciseMedia(id: string, extension: string, bytes: Buffer): Promise<string> {
  await mkdir(EXERCISE_MEDIA_DIRECTORY, { recursive: true });
  const storedName = `${id}${extension}`;
  await writeFile(join(EXERCISE_MEDIA_DIRECTORY, storedName), bytes);
  return storedName;
}

export async function removeExerciseMedia(storedName: string | null): Promise<void> {
  if (!storedName || !/^[0-9a-f-]{36}\.(png|jpg|webp|mp4|webm)$/.test(storedName)) {
    return;
  }
  await rm(join(EXERCISE_MEDIA_DIRECTORY, storedName), { force: true });
}

export function exerciseMediaPath(storedName: string): string {
  return join(EXERCISE_MEDIA_DIRECTORY, storedName);
}

function matches(bytes: Buffer, type: MediaType): boolean {
  if (type === 'image/png') {
    return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (type === 'image/jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (type === 'image/webp') {
    return bytes.length >= 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  if (type === 'video/mp4') {
    return bytes.length >= 12 && bytes.subarray(4, 8).toString('ascii') === 'ftyp';
  }
  return bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3;
}
