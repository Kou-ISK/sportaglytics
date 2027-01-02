import {
  isNativeFontName,
  isNativeRgba,
} from '../../../src/types/settings/nativeAppearance';
import type {
  NativeButtonAppearance,
  NativeCanvasAppearance,
  NativeRgba,
  NativeTextAppearance,
} from '../../../src/types/settings/nativeAppearance';
import { UnsupportedWindow, demand } from './binaryPropertyList';
import { field } from './nativeArchive';
import type { openNativeArchive } from './nativeArchive';
import { decodeNativeBitmap } from './nativeBitmap';
import { encodeNativeBitmapPng } from './nativeBitmapPng';
import {
  NATIVE_BITMAP_MAX_BASE64,
  NATIVE_LAYOUT_BITMAP_MAX_BASE64,
  NATIVE_LAYOUT_BITMAP_MAX_PIXELS,
} from '../../../src/types/settings/nativeBitmap';
import type { NativeButtonBitmap } from '../../../src/types/settings/nativeBitmap';

export const BUTTON_APPEARANCE_FIELDS = [
  'm_backgroundColor.cw',
  'm_backgroundCGImage',
  'm_borderCGColor',
  'm_borderWidth',
  'm_buttonOpacity',
  'm_nameStringAttributes.cw',
  'm_hotkeyStringAttributes.cw',
  'm_showHotkey',
  'm_showTitle',
  'm_showOutput',
  'm_defaultOutput',
  'm_outputStringAttributes.cw',
  'm_showIdentifiers',
  'm_wrapText',
] as const;

type Archive = ReturnType<typeof openNativeArchive>;
type Fields = Map<string, number>;

/** A bad optional appearance field must not discard otherwise usable geometry. */
export function createNativeAppearanceReader(a: Archive): {
  readButton: (
    b: Fields,
    omitted: Set<string>,
  ) => NativeButtonAppearance | undefined;
  readCanvas: (omitted: Set<string>) => NativeCanvasAppearance | undefined;
} {
  const p = a.plist;
  // A repeated UID still occupies space on every button of the JSON copy.
  let remainingOutput = 1_048_576;
  let remainingPixels = NATIVE_LAYOUT_BITMAP_MAX_PIXELS;
  let remainingEncoded = NATIVE_LAYOUT_BITMAP_MAX_BASE64;
  const dictionary = (ref: number, max: number): Fields => {
    const d = p.dict(a.deref(ref));
    const names = d.get('NS.keys');
    const values = d.get('NS.objects');
    demand(
      names !== undefined && values !== undefined,
      '未対応の外観情報です。',
    );
    const keys = p.array(names, max);
    const refs = p.array(values, max);
    demand(keys.length === refs.length, '外観情報が不正です。');
    const result = new Map(
      keys.map((key, i) => [p.text(a.deref(key), 128), refs[i]]),
    );
    demand(result.size === keys.length, '外観情報が重複しています。');
    return result;
  };
  const optional = <T>(
    source: Fields,
    key: string,
    omitted: Set<string>,
    read: (ref: number) => T | undefined,
  ): T | undefined => {
    const ref = source.get(key);
    if (ref === undefined) return undefined;
    try {
      const value = read(ref);
      if (value !== undefined) return value;
    } catch (error) {
      if (!(error instanceof UnsupportedWindow)) throw error;
    }
    omitted.add(key);
    return undefined;
  };
  const readBitmap = (ref: number): NativeButtonBitmap | undefined => {
    if (remainingPixels <= 0 || remainingEncoded <= 0) return undefined;
    const m = dictionary(ref, 3);
    const width = p.coordinate(a.deref(field(m, 'width')));
    const height = p.coordinate(a.deref(field(m, 'height')));
    const data = p.dict(a.deref(field(m, 'data')));
    const compressed = p.bytes(field(data, 'NS.data'));
    const bitmap = decodeNativeBitmap(
      width,
      height,
      compressed,
      remainingPixels,
    );
    if (!bitmap) return undefined;
    // Charge decoded pixels before re-encoding, even if its PNG exceeds the budget.
    remainingPixels -= width * height;
    const sizeBound = Math.min(NATIVE_BITMAP_MAX_BASE64, remainingEncoded);
    const png = encodeNativeBitmapPng(bitmap);
    if (4 * Math.ceil(png.length / 3) > sizeBound) return undefined;
    const pngBase64 = png.toString('base64');
    remainingEncoded -= pngBase64.length;
    return { width, height, pngBase64 };
  };
  const color = (ref: number): NativeRgba | undefined => {
    const m = dictionary(ref, 4);
    const read = (key: string): number | undefined => {
      const value = m.get(key);
      return value === undefined ? undefined : p.coordinate(a.deref(value));
    };
    const value = { r: read('r'), g: read('g'), b: read('b'), a: read('a') };
    return isNativeRgba(value) ? value : undefined;
  };
  const readNumber = (
    value: number,
    min: number,
    max: number,
  ): number | undefined => (value >= min && value <= max ? value : undefined);
  const readCanvas = (
    omitted: Set<string>,
  ): NativeCanvasAppearance | undefined => {
    const fill = optional(a.top, 'm_backgroundColor', omitted, color);
    return fill ? { fill } : undefined;
  };
  const readButton = (
    b: Fields,
    omitted: Set<string>,
  ): NativeButtonAppearance | undefined => {
    const readText = (
      ref: number,
      fieldName: string,
    ): NativeTextAppearance | undefined => {
      const d = dictionary(ref, 16);
      const attr = new Set<string>();
      const readFont = (v: number): NativeTextAppearance => {
        // Observed both as a flat map and as a keyed Cocoa dictionary.
        const raw = p.dict(a.deref(v));
        const keyed = raw.has('NS.keys') || raw.has('NS.objects');
        const f = keyed ? dictionary(v, 8) : raw;
        const size = optional(f, 'NSFontSizeAttribute', attr, (r) =>
          readNumber(p.coordinate(keyed ? a.deref(r) : r), 1, 512),
        );
        const name = optional(f, 'NSFontNameAttribute', attr, (r) => {
          const candidate = p.text(a.deref(r), 128);
          return isNativeFontName(candidate) ? candidate : undefined;
        });
        return {
          ...(size !== undefined ? { fontSize: size } : {}),
          ...(name !== undefined ? { fontName: name } : {}),
        };
      };
      const font = optional(d, '__CWFont', attr, readFont);
      const foreground = optional(d, '__CWForegroundColor', attr, color);
      const underline = optional(d, 'NSUnderline', attr, (r) => {
        const value = p.integer(a.deref(r));
        return value === 0 || value === 1 ? value === 1 : undefined;
      });
      if (
        attr.size ||
        [...d.keys()].some(
          (k) =>
            !['__CWFont', '__CWForegroundColor', 'NSUnderline'].includes(k),
        )
      )
        omitted.add(fieldName);
      const appearance = {
        ...font,
        ...(foreground ? { color: foreground } : {}),
        ...(underline !== undefined ? { underline } : {}),
      };
      return Object.keys(appearance).length ? appearance : undefined;
    };
    const fill = optional(b, 'm_backgroundColor.cw', omitted, color);
    const image = optional(b, 'm_backgroundCGImage', omitted, readBitmap);
    const border = optional(b, 'm_borderCGColor', omitted, color);
    const borderWidth = optional(b, 'm_borderWidth', omitted, (r) =>
      readNumber(p.coordinate(r), 0, 64),
    );
    const opacity = optional(b, 'm_buttonOpacity', omitted, (r) =>
      readNumber(p.coordinate(r), 0, 1),
    );
    const readStyle = (fieldName: string) =>
      optional(b, fieldName, omitted, (ref) => readText(ref, fieldName));
    const name = readStyle('m_nameStringAttributes.cw');
    const outputText = readStyle('m_outputStringAttributes.cw');
    const showOutput = optional(b, 'm_showOutput', omitted, (r) => p.boolean(r));
    const defaultOutput = optional(b, 'm_defaultOutput', omitted, (ref) => {
      const text = p.text(a.deref(ref), Math.min(4096, remainingOutput));
      remainingOutput -= text.length;
      return text;
    });
    const hotkeyText = readStyle('m_hotkeyStringAttributes.cw');
    const showHotkey = optional(b, 'm_showHotkey', omitted, (r) =>
      p.boolean(r),
    );
    const showTitle = optional(b, 'm_showTitle', omitted, (r) => p.boolean(r));
    const showIdentifiers = optional(b, 'm_showIdentifiers', omitted, (r) =>
      p.boolean(r),
    );
    const wrapText = optional(b, 'm_wrapText', omitted, (r) => p.boolean(r));
    const appearance = {
      ...(fill ? { fill } : {}),
      ...(image ? { image } : {}),
      ...(border ? { border } : {}),
      ...(borderWidth !== undefined ? { borderWidth } : {}),
      ...(opacity !== undefined ? { opacity } : {}),
      ...(name ? { name } : {}),
      ...(outputText ? { outputText } : {}),
      ...(showOutput !== undefined ? { showOutput } : {}),
      ...(defaultOutput !== undefined ? { defaultOutput } : {}),
      ...(hotkeyText ? { hotkeyText } : {}),
      ...(showHotkey !== undefined ? { showHotkey } : {}),
      ...(showTitle !== undefined ? { showTitle } : {}),
      ...(showIdentifiers !== undefined ? { showIdentifiers } : {}),
      ...(wrapText !== undefined ? { wrapText } : {}),
    };
    return Object.keys(appearance).length ? appearance : undefined;
  };
  return { readButton, readCanvas };
}
