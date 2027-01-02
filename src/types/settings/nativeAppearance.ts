import { isNativeButtonBitmap } from './nativeBitmap';
import type { NativeButtonBitmap } from './nativeBitmap';

// The portable subset of archived Sportscode appearance. Store numbers, never CSS.
export interface NativeRgba {
  r: number;
  g: number;
  b: number;
  a: number;
}
export interface NativeTextAppearance {
  color?: NativeRgba;
  fontName?: string;
  fontSize?: number;
  underline?: boolean;
}
export interface NativeButtonAppearance {
  fill?: NativeRgba;
  image?: NativeButtonBitmap;
  border?: NativeRgba;
  borderWidth?: number;
  opacity?: number;
  name?: NativeTextAppearance;
  showOutput?: boolean;
  defaultOutput?: string;
  outputText?: NativeTextAppearance;
  showHotkey?: boolean;
  hotkeyText?: NativeTextAppearance;
  showTitle?: boolean;
  showIdentifiers?: boolean;
  wrapText?: boolean;
}
export interface NativeCanvasAppearance {
  fill?: NativeRgba;
}

const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const between = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
export const isNativeRgba = (v: unknown): v is NativeRgba =>
  object(v) && [v.r, v.g, v.b, v.a].every((n) => between(n, 0, 1));
export const isNativeFontName = (v: unknown): v is string =>
  typeof v === 'string' &&
  v.length <= 128 &&
  /^[\p{L}\p{M}\p{N} ._+-]+$/u.test(v);
const maybe = <T>(
  v: unknown,
  check: (v: unknown) => v is T,
): v is T | undefined => v === undefined || check(v);
const bool = (v: unknown): v is boolean => typeof v === 'boolean';
export const isNativeTextAppearance = (v: unknown): v is NativeTextAppearance =>
  object(v) &&
  maybe(v.color, isNativeRgba) &&
  maybe(v.fontName, isNativeFontName) &&
  (v.fontSize === undefined || between(v.fontSize, 1, 512)) &&
  maybe(v.underline, bool);
export const isNativeButtonAppearance = (
  v: unknown,
): v is NativeButtonAppearance =>
  object(v) &&
  maybe(v.fill, isNativeRgba) &&
  maybe(v.image, isNativeButtonBitmap) &&
  maybe(v.border, isNativeRgba) &&
  (v.borderWidth === undefined || between(v.borderWidth, 0, 64)) &&
  (v.opacity === undefined || between(v.opacity, 0, 1)) &&
  maybe(v.name, isNativeTextAppearance) &&
  maybe(v.showHotkey, bool) &&
  maybe(v.hotkeyText, isNativeTextAppearance) &&
  maybe(v.showTitle, bool) &&
  maybe(v.showOutput, bool) &&
  maybe(v.outputText, isNativeTextAppearance) &&
  (v.defaultOutput === undefined ||
    (typeof v.defaultOutput === 'string' && v.defaultOutput.length <= 4096)) &&
  maybe(v.showIdentifiers, bool) &&
  maybe(v.wrapText, bool);
export const isNativeCanvasAppearance = (
  v: unknown,
): v is NativeCanvasAppearance => object(v) && maybe(v.fill, isNativeRgba);
