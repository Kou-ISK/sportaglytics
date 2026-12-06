import { Buffer } from 'node:buffer';
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { decodeNativeBitmap } from './nativeBitmap';

describe('archived native bitmaps', () => {
  const raw = Buffer.from([
    240, 32, 5, 255, 0, 64, 100, 128, 0, 0, 0, 0, 7, 69, 210, 255,
  ]);
  const encoded = deflateSync(raw);
  it('keeps top-down RGBA order and restores straight alpha', () => {
    const bitmap = decodeNativeBitmap(2, 2, encoded, 4);
    expect(bitmap?.width).toBe(2);
    expect(bitmap?.height).toBe(2);
    expect([...bitmap!.rgba]).toEqual([
      240, 32, 5, 255, 0, 128, 199, 128, 0, 0, 0, 0, 7, 69, 210, 255,
    ]);
  });
  it('honors exact dimensions and the caller pixel budget', () => {
    for (const [w, h, budget] of [
      [0, 2, 4],
      [0.5, 8, 4],
      [2, 2, 3],
      [2, 3, 6],
      [2, 1, 2],
      [4097, 1, 4097],
      [4096, 4096, 16_777_216],
      [2, 2, Infinity],
    ])
      expect(decodeNativeBitmap(w, h, encoded, budget)).toBeUndefined();
  });
  it('rejects truncated, trailing and out-of-range premultiplied data', () => {
    const impossible = Buffer.from(raw);
    impossible[8] = 1;
    for (const invalid of [
      encoded.subarray(0, -1),
      Buffer.concat([encoded, Buffer.from([0])]),
      Buffer.concat([encoded, encoded]),
      deflateSync(impossible),
      Buffer.alloc(2 * 1024 * 1024 + 1),
    ])
      expect(decodeNativeBitmap(2, 2, invalid, 4)).toBeUndefined();
  });
});
