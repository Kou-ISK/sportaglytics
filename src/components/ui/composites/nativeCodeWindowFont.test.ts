import { expect, test, vi } from 'vitest';
import { registerNativeCodeWindowFont } from './nativeCodeWindowFont';

function fakeDocumentFonts() {
  const seen: [string, string][] = [];
  const add = vi.fn();
  const remove = vi.fn();
  const fonts = { add, delete: remove } as unknown as FontFaceSet;
  class Face {
    constructor(alias: string, source: string) {
      seen.push([alias, source]);
    }
  }
  return { seen, add, remove, fonts, face: Face as unknown as typeof FontFace };
}

test('registers one installed face per name and document until its last user leaves', () => {
  const a = fakeDocumentFonts();
  const b = fakeDocumentFonts();
  const n = 'HelveticaNeue-Bold';
  const one = registerNativeCodeWindowFont(n, a.fonts, a.face);
  const two = registerNativeCodeWindowFont(n, a.fonts, a.face);
  const otherDocument = registerNativeCodeWindowFont(n, b.fonts, b.face);

  expect(a.seen).toHaveLength(1);
  expect(a.seen[0][0]).toMatch(/^stg-native-[0-9a-f-]+$/);
  expect(a.seen[0][1]).toBe('local("HelveticaNeue-Bold")');
  expect(a.add).toHaveBeenCalledTimes(1);
  expect(b.add).toHaveBeenCalledTimes(1);

  one();
  one();
  expect(a.remove).not.toHaveBeenCalled();
  two();
  expect(a.remove).toHaveBeenCalledWith(a.add.mock.calls[0][0]);
  expect(b.remove).not.toHaveBeenCalled();
  otherDocument();
  expect(b.remove).toHaveBeenCalledWith(b.add.mock.calls[0][0]);
});

test('never registers a face from invalid source text', () => {
  const a = fakeDocumentFonts();
  registerNativeCodeWindowFont('"wrong"', a.fonts, a.face)();
  expect(a.seen).toEqual([]);
  expect(a.add).not.toHaveBeenCalled();
});
