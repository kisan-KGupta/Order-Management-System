import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp, { type Metadata, type OutputInfo } from 'sharp';
import { BadRequestError } from './errors.js';

const BACKEND_ROOT = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGE_DIMENSION = 4096;
export const MIN_IMAGE_DIMENSION = 16;
export const MAX_IMAGES_PER_PRODUCT = 5;

const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);
const STORAGE_KEY_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;

export function getUploadsDir(): string {
  const subdir = process.env.NODE_ENV === 'test' ? 'test-products' : 'products';
  return path.join(BACKEND_ROOT, 'uploads', subdir);
}

export function isValidStorageKey(storageKey: string): boolean {
  return STORAGE_KEY_RE.test(storageKey);
}

export function resolveStoragePath(storageKey: string): string {
  if (!isValidStorageKey(storageKey)) {
    throw new BadRequestError('Invalid image identifier');
  }
  const dir = getUploadsDir();
  const resolved = path.resolve(dir, storageKey);
  if (!resolved.startsWith(dir + path.sep)) {
    throw new BadRequestError('Invalid image path');
  }
  return resolved;
}

export interface ProcessedImage {
  storageKey: string;
  mimeType: 'image/webp';
  byteSize: number;
  width: number;
  height: number;
}

function looksLikeSvgOrText(buffer: Buffer): boolean {
  const head = buffer.subarray(0, 256).toString('utf8').trimStart().toLowerCase();
  return head.startsWith('<svg') || head.startsWith('<?xml') || head.startsWith('<!doctype');
}

export async function processAndStoreImage(buffer: Buffer): Promise<ProcessedImage> {
  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
    throw new BadRequestError('Image size must be between 1 byte and 5 MB');
  }

  if (looksLikeSvgOrText(buffer)) {
    throw new BadRequestError('SVG and text payloads are not permitted');
  }

  let metadata: Metadata;
  try {
    metadata = await sharp(buffer, { limitInputPixels: MAX_IMAGE_DIMENSION * MAX_IMAGE_DIMENSION })
      .metadata();
  } catch {
    throw new BadRequestError('Unsupported or corrupted image file');
  }

  if (!metadata.format || !ALLOWED_FORMATS.has(metadata.format)) {
    throw new BadRequestError('Only JPEG, PNG, and WebP images are supported');
  }

  const rawWidth = metadata.width ?? 0;
  const rawHeight = metadata.height ?? 0;
  if (
    rawWidth < MIN_IMAGE_DIMENSION ||
    rawHeight < MIN_IMAGE_DIMENSION ||
    rawWidth > MAX_IMAGE_DIMENSION ||
    rawHeight > MAX_IMAGE_DIMENSION
  ) {
    throw new BadRequestError(
      `Image dimensions must be between ${MIN_IMAGE_DIMENSION}px and ${MAX_IMAGE_DIMENSION}px`,
    );
  }

  let output: { data: Buffer; info: OutputInfo };
  try {
    output = await sharp(buffer, { limitInputPixels: MAX_IMAGE_DIMENSION * MAX_IMAGE_DIMENSION })
      .rotate()
      .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 84 })
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw new BadRequestError('Failed to decode and normalize image');
  }

  const storageKey = `${crypto.randomUUID()}.webp`;
  const dir = getUploadsDir();
  await fs.mkdir(dir, { recursive: true });
  const targetPath = resolveStoragePath(storageKey);
  await fs.writeFile(targetPath, output.data, { flag: 'wx' });

  return {
    storageKey,
    mimeType: 'image/webp',
    byteSize: output.data.length,
    width: output.info.width,
    height: output.info.height,
  };
}

export async function deleteStoredImage(storageKey: string): Promise<void> {
  if (!isValidStorageKey(storageKey)) return;
  try {
    await fs.unlink(resolveStoragePath(storageKey));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw err;
    }
  }
}
