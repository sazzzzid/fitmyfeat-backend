import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const GALLERY_DIRECTORY = join(process.cwd(), 'storage', 'website-gallery');

const TYPES = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' } as const;
type ImageType = keyof typeof TYPES;

export interface GalleryFile {
  buffer: Buffer;
  mimetype: string;
  size: number;
  originalname?: string;
}

export function galleryImage(file: GalleryFile | undefined) {
  if (!file || file.size < 1 || file.size > 2_000_000) return undefined;
  const contentType = file.mimetype as ImageType;
  const extension = TYPES[contentType];
  if (!extension || !matches(file.buffer, contentType)) return undefined;
  const base = (file.originalname ?? 'photo').replace(/\.[^.]+$/, '').replace(/[^\w .,&-]/g, '').trim();
  const clipped = (base.length > 0 ? base : 'photo').slice(0, 80 - extension.length);
  return { extension, contentType, fileName: `${clipped}${extension}` };
}

export async function writeGalleryImage(id: string, extension: string, bytes: Buffer): Promise<string> {
  await mkdir(GALLERY_DIRECTORY, { recursive: true });
  const storedName = `${id}${extension}`;
  await writeFile(join(GALLERY_DIRECTORY, storedName), bytes);
  return storedName;
}

export async function removeGalleryImage(storedName: string): Promise<void> {
  if (!/^[0-9a-f-]{36}\.(png|jpg|webp)$/.test(storedName)) return;
  await rm(join(GALLERY_DIRECTORY, storedName), { force: true });
}

export function galleryPath(storedName: string): string {
  return join(GALLERY_DIRECTORY, storedName);
}

function matches(bytes: Buffer, type: ImageType): boolean {
  if (type === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (type === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return bytes.length >= 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP';
}
