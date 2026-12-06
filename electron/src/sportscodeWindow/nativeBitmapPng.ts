import { Buffer } from 'node:buffer';
import { crc32, deflateSync } from 'node:zlib';
import type { NativeBitmap } from './nativeBitmap';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const chunk = (name: string, data: Buffer): Buffer => {
  const result = Buffer.alloc(data.length + 12);
  result.writeUInt32BE(data.length, 0);
  result.write(name, 4, 4, 'ascii');
  data.copy(result, 8);
  result.writeUInt32BE(crc32(result.subarray(4, -4)), result.length - 4);
  return result;
};

/** Build a new PNG from verified pixels, not from input image metadata. */
export function encodeNativeBitmapPng(bitmap: NativeBitmap): Buffer {
  const { width, height, rgba } = bitmap;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6; // RGBA, straight alpha
  const rowBytes = 4 * width;
  const scanlines = Buffer.alloc(height * (rowBytes + 1));
  for (let row = 0; row < height; row++) {
    const offset = row * rowBytes;
    rgba.copy(scanlines, offset + row + 1, offset, offset + rowBytes);
  }
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(scanlines)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
