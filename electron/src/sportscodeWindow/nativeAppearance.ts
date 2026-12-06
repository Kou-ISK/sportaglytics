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
import type { openNativeArchive } from './nativeArchive';

export const BUTTON_APPEARANCE_FIELDS = [
  'm_backgroundColor.cw',
  'm_borderCGColor',
  'm_borderWidth',
  'm_buttonOpacity',
  'm_nameStringAttributes.cw',
  'm_showTitle',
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
    const readName = (ref: number): NativeTextAppearance | undefined => {
      const d = dictionary(ref, 16);
      const attr = new Set<string>();
      const readFont = (v: number): NativeTextAppearance => {
        // __CWFont uses a raw keyed dictionary, unlike the color objects.
        const f = p.dict(a.deref(v));
        const size = optional(f, 'NSFontSizeAttribute', attr, (r) =>
          readNumber(p.coordinate(r), 1, 512),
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
        omitted.add('m_nameStringAttributes.cw');
      const appearance = {
        ...font,
        ...(foreground ? { color: foreground } : {}),
        ...(underline !== undefined ? { underline } : {}),
      };
      return Object.keys(appearance).length ? appearance : undefined;
    };
    const fill = optional(b, 'm_backgroundColor.cw', omitted, color);
    const border = optional(b, 'm_borderCGColor', omitted, color);
    const borderWidth = optional(b, 'm_borderWidth', omitted, (r) =>
      readNumber(p.coordinate(r), 0, 64),
    );
    const opacity = optional(b, 'm_buttonOpacity', omitted, (r) =>
      readNumber(p.coordinate(r), 0, 1),
    );
    const name = optional(b, 'm_nameStringAttributes.cw', omitted, readName);
    const showTitle = optional(b, 'm_showTitle', omitted, (r) => p.boolean(r));
    const showIdentifiers = optional(b, 'm_showIdentifiers', omitted, (r) =>
      p.boolean(r),
    );
    const wrapText = optional(b, 'm_wrapText', omitted, (r) => p.boolean(r));
    const appearance = {
      ...(fill ? { fill } : {}),
      ...(border ? { border } : {}),
      ...(borderWidth !== undefined ? { borderWidth } : {}),
      ...(opacity !== undefined ? { opacity } : {}),
      ...(name ? { name } : {}),
      ...(showTitle !== undefined ? { showTitle } : {}),
      ...(showIdentifiers !== undefined ? { showIdentifiers } : {}),
      ...(wrapText !== undefined ? { wrapText } : {}),
    };
    return Object.keys(appearance).length ? appearance : undefined;
  };
  return { readButton, readCanvas };
}
