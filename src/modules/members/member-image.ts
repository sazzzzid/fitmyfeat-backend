import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const MEMBER_IMAGE_INVALID = 'Member image must be an image';
export const MEMBER_IMAGE_DIRECTORY = join(process.cwd(), 'uploads', 'member-images');
const MAX_BYTES = 2_000_000;

const TYPES = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
} as const;

type ImageType = keyof typeof TYPES;

export interface MemberImageFile {
  buffer: Buffer;
  mimetype: string;
  size: number;
}

export function memberExtension(file: MemberImageFile | undefined): string | undefined {
  if (!file || file.size < 1 || file.size > MAX_BYTES) {
    return undefined;
  }
  const type = file.mimetype as ImageType;
  const extension = TYPES[type];
  if (!extension || !matches(file.buffer, type)) {
    return undefined;
  }
  return extension;
}

export async function writeMemberImage(memberId: string, extension: string, bytes: Buffer): Promise<string> {
  await mkdir(MEMBER_IMAGE_DIRECTORY, { recursive: true });
  const names = await readdir(MEMBER_IMAGE_DIRECTORY);
  await Promise.all(
    names
      .filter((name) => name.startsWith(`${memberId}.`))
      .map((name) => rm(join(MEMBER_IMAGE_DIRECTORY, name), { force: true })),
  );
  await writeFile(join(MEMBER_IMAGE_DIRECTORY, `${memberId}${extension}`), bytes);
  return `/uploads/member-images/${memberId}${extension}`;
}

export async function removeMemberImage(memberId: string): Promise<void> {
  if (!/^[0-9a-f-]{36}$/i.test(memberId)) {
    return;
  }
  await Promise.all(
    Object.values(TYPES).map((extension) => rm(join(MEMBER_IMAGE_DIRECTORY, `${memberId}${extension}`), { force: true })),
  );
}

function matches(bytes: Buffer, type: ImageType): boolean {
  if (type === 'image/png') {
    return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  if (type === 'image/jpeg') {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (type === 'image/gif') {
    const head = bytes.subarray(0, 6).toString('ascii');
    return head === 'GIF87a' || head === 'GIF89a';
  }
  return (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
    bytes.subarray(8, 12).toString('ascii') === 'WEBP'
  );
}
