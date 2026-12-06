import { useEffect } from 'react';
import { isNativeFontName } from '../../../types/settings/nativeAppearance';

type Registration = { face: FontFace; uses: number };
const activeFaces = new WeakMap<FontFaceSet, Map<string, Registration>>();

function familyAlias(name: string): string {
  return (
    'stg-native-' +
    Array.from(name, (c) => c.codePointAt(0)!.toString(16)).join('-')
  );
}

/** Cocoa NSFontNameAttribute can contain a face name, not a CSS family name. */
export function registerNativeCodeWindowFont(
  name: string,
  fonts: FontFaceSet,
  makeFace: typeof FontFace,
): () => void {
  if (!isNativeFontName(name)) return () => undefined;
  let entries = activeFaces.get(fonts);
  if (!entries) {
    entries = new Map();
    activeFaces.set(fonts, entries);
  }
  let known = entries.get(name);
  if (!known) {
    const face = new makeFace(familyAlias(name), `local("${name}")`);
    fonts.add(face);
    known = { face, uses: 0 };
    entries.set(name, known);
  }
  known.uses++;
  const entry = known;
  const registrations = entries;
  let retained = true;
  return () => {
    if (!retained) return;
    retained = false;
    if (--entry.uses === 0) {
      fonts.delete(entry.face);
      registrations.delete(name);
    }
  };
}

export function useNativeCodeWindowFont(name?: string): string | undefined {
  const validName = isNativeFontName(name) ? name : undefined;
  useEffect(() => {
    if (!validName || !document.fonts || typeof FontFace !== 'function') return;
    return registerNativeCodeWindowFont(validName, document.fonts, FontFace);
  }, [validName]);
  return validName
    ? `${familyAlias(validName)}, "${validName}", sans-serif`
    : undefined;
}
