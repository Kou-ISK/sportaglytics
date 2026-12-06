import { Buffer } from 'node:buffer';
import { inflateSync } from 'node:zlib';
import { expect, it } from 'vitest';
import {
  isNativeBitmapBudget,
  isNativeButtonBitmap,
} from '../../../src/types/settings/nativeBitmap';
import { encodeNativeBitmapPng } from './nativeBitmapPng';

it('normalizes straight RGBA as a PNG without third-party chunks', () => {
  const rgba = Buffer.from([255, 32, 5, 255, 7, 64, 199, 128]);
  const encoded = encodeNativeBitmapPng({ width: 1, height: 2, rgba });
  expect(encoded.subarray(0, 8)).toEqual(
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  );
  expect(encoded.toString('ascii', 12, 16)).toBe('IHDR');
  expect(encoded.readUInt32BE(16)).toBe(1);
  expect(encoded.readUInt32BE(20)).toBe(2);
  expect([...encoded.subarray(24, 29)]).toEqual([8, 6, 0, 0, 0]);
  expect(encoded.toString('ascii', 37, 41)).toBe('IDAT');
  const next = 41 + encoded.readUInt32BE(33);
  expect([...inflateSync(encoded.subarray(41, next))]).toEqual([
    0, 255, 32, 5, 255, 0, 7, 64, 199, 128,
  ]);
  expect(encoded.toString('ascii', next + 8, next + 12)).toBe('IEND');
  expect(encoded.length).toBe(next + 16);
});

it('rejects edited dimensions and URL strings in persisted metadata', () => {
  const pngBase64 = encodeNativeBitmapPng({
    width: 1,
    height: 1,
    rgba: Buffer.from([1, 2, 3, 255]),
  }).toString('base64');
  const asset = { width: 1, height: 1, pngBase64 };
  expect(isNativeButtonBitmap(asset)).toBe(true);
  expect(isNativeButtonBitmap({ ...asset, width: 2 })).toBe(false);
  expect(
    isNativeButtonBitmap({ ...asset, pngBase64: 'https://example.test/a.png' }),
  ).toBe(false);
  expect(
    isNativeButtonBitmap({
      ...asset,
      pngBase64: 'data:image/png;base64,' + pngBase64,
    }),
  ).toBe(false);
  expect(isNativeBitmapBudget([asset, asset])).toBe(true);
  const large = { ...asset, width: 2048, height: 2048 };
  expect(isNativeBitmapBudget([large, large, large])).toBe(true);
  expect(isNativeBitmapBudget([large, large, large, large])).toBe(false);
});
