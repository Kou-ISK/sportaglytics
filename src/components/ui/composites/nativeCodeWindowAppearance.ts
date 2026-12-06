import type { NativeRgba } from '../../../types/settings/nativeAppearance';

export function nativeCodeWindowColor(color?: NativeRgba): string | undefined {
  if (!color) return undefined;
  const { r, g, b, a } = color;
  return `rgba(${r * 255}, ${g * 255}, ${b * 255}, ${a})`;
}
