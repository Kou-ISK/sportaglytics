export interface NativeButtonBitmap {
  width: number;
  height: number;
  pngBase64: string;
}

export const NATIVE_BITMAP_MAX_BASE64 = 2 * 1024 * 1024;
export const NATIVE_LAYOUT_BITMAP_MAX_BASE64 = 5 * 1024 * 1024;
export const NATIVE_LAYOUT_BITMAP_MAX_PIXELS = 12 * 1024 * 1024;

// Never accept a URI or other image types from user-controlled layout JSON.
// Match the canonical generated PNG header before handing bytes to Chromium.
export function isNativeButtonBitmap(
  value: unknown,
): value is NativeButtonBitmap {
  if (!value || typeof value !== 'object') return false;
  if (!('width' in value) || !('height' in value) || !('pngBase64' in value))
    return false;
  const { width, height, pngBase64 } = value;
  if (
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > 4096 ||
    height > 4096 ||
    width * height > 4_194_304 ||
    typeof pngBase64 !== 'string' ||
    pngBase64.length < 80 ||
    pngBase64.length > NATIVE_BITMAP_MAX_BASE64 ||
    pngBase64.length % 4 !== 0 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(pngBase64)
  )
    return false;
  try {
    const head = globalThis.atob(pngBase64.slice(0, 44));
    const byte = (index: number): number => head.charCodeAt(index);
    const u32 = (index: number): number =>
      byte(index) * 16_777_216 +
      byte(index + 1) * 65_536 +
      byte(index + 2) * 256 +
      byte(index + 3);
    return (
      head.startsWith('\x89PNG\r\n\x1a\n\0\0\0\rIHDR') &&
      u32(16) === width &&
      u32(20) === height &&
      head.slice(24, 29) === '\x08\x06\0\0\0'
    );
  } catch {
    return false;
  }
}

/** Bound the aggregate of already-validated native button images per layout. */
export function isNativeBitmapBudget(
  images: Iterable<NativeButtonBitmap>,
): boolean {
  let size = 0;
  let pixels = 0;
  for (const bitmap of images) {
    size += bitmap.pngBase64.length;
    pixels += bitmap.width * bitmap.height;
    if (
      size > NATIVE_LAYOUT_BITMAP_MAX_BASE64 ||
      pixels > NATIVE_LAYOUT_BITMAP_MAX_PIXELS
    )
      return false;
  }
  return true;
}
