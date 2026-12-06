import { inflateSync } from 'node:zlib';
import { Buffer } from 'node:buffer';

const MAX_EDGE = 4096;
const MAX_PIXELS = 4_194_304;
const MAX_COMPRESSED = 2 * 1024 * 1024;

export interface NativeBitmap {
  width: number;
  height: number;
  rgba: Buffer;
}

/**
 * Hudl Design Toolkit's archived donut and bar bitmaps match the paired PNGs
 * as top-down, row-major RGBA with premultiplied alpha. Return straight alpha
 * for use by standard image encoders. This function does not load any files.
 */
export function decodeNativeBitmap(
  width: number,
  height: number,
  compressed: Buffer,
  remainingPixels: number,
): NativeBitmap | undefined {
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > MAX_EDGE ||
    height > MAX_EDGE ||
    !Number.isSafeInteger(remainingPixels) ||
    width * height > Math.min(remainingPixels, MAX_PIXELS) ||
    compressed.length < 8 ||
    compressed.length > MAX_COMPRESSED
  )
    return undefined;

  const expected = width * height * 4;
  let rgba: Buffer;
  try {
    const decoded: unknown = inflateSync(compressed, {
      maxOutputLength: expected,
      info: true,
    });
    if (
      typeof decoded !== 'object' ||
      decoded === null ||
      !('buffer' in decoded) ||
      !('engine' in decoded) ||
      !Buffer.isBuffer(decoded.buffer) ||
      decoded.buffer.length !== expected ||
      typeof decoded.engine !== 'object' ||
      decoded.engine === null ||
      !('bytesWritten' in decoded.engine) ||
      decoded.engine.bytesWritten !== compressed.length
    )
      return undefined;
    rgba = decoded.buffer;
  } catch {
    return undefined;
  }

  for (let i = 0; i < expected; i += 4) {
    const alpha = rgba[i + 3];
    if (alpha === 255) continue;
    for (let c = i; c < i + 3; c++) {
      if (rgba[c] > alpha) return undefined;
      rgba[c] = alpha ? Math.round((rgba[c] * 255) / alpha) : 0;
    }
  }
  return { width, height, rgba };
}
