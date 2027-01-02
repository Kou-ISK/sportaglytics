import { isNativeButtonOrigin } from '../../../src/types/settings/nativeDraft';
import { isDeepStrictEqual } from 'node:util';
import type { CodeWindowLayout } from '../../../src/types/settings/coreTypes';
import type { NativeButtonAppearance } from '../../../src/types/settings/nativeAppearance';
import type { NativeButtonTiming } from '../../../src/types/settings/nativeDraft';

const timingFields: Record<keyof NativeButtonTiming, string> = {
  customLeadEnabled: 'm_hasCustomLeadTime',
  customLeadSeconds: 'm_customLeadTime',
  lagEnabled: 'm_hasLagTime',
  lagSeconds: 'm_lagTime',
  lagReactive: 'm_lagTimeIsReactive',
};
const paintFields: Record<keyof NativeButtonAppearance, string> = {
  fill: 'm_backgroundColor.cw',
  image: 'm_backgroundCGImage',
  border: 'm_borderCGColor',
  borderWidth: 'm_borderWidth',
  opacity: 'm_buttonOpacity',
  name: 'm_nameStringAttributes.cw',
  hotkeyText: 'm_hotkeyStringAttributes.cw',
  showHotkey: 'm_showHotkey',
  showTitle: 'm_showTitle',
  showOutput: 'm_showOutput',
  defaultOutput: 'm_defaultOutput',
  outputText: 'm_outputStringAttributes.cw',
  showIdentifiers: 'm_showIdentifiers',
  wrapText: 'm_wrapText',
};

// Older v4 drafts stored whole-document omission markers instead of these
// values. Reconcile only from the original archive with a complete one-to-one
// match. An observed zero/false is evidence, absence alone is not.
export function recoverObservations(
  source: CodeWindowLayout,
  saved: readonly unknown[],
  omissions: readonly string[],
) {
  const decoded = new Set<string>();
  const appearances = new Map<string, NativeButtonAppearance>();
  const none = () => ({
    decoded: new Set<string>(),
    appearances: new Map<string, NativeButtonAppearance>(),
  });
  const pending = new Set(omissions);
  const current = new Set(source.nativeDraft?.omittedButtonFields);
  if (!pending.size) return none();
  const remaining = new Map(source.buttons.map((b) => [b.id, b.nativeOrigin]));
  const seen = new Set<string>();
  if (remaining.size !== source.buttons.length) return none();
  for (const button of saved) {
    if (
      !button ||
      typeof button !== 'object' ||
      !('id' in button) ||
      typeof button.id !== 'string' ||
      seen.has(button.id) ||
      !('type' in button)
    )
      return none();
    seen.add(button.id);
    const raw = remaining.get(button.id);
    if (button.type !== 'native' && !raw && !('nativeOrigin' in button))
      continue;
    if (!raw || button.type !== 'native' || !('nativeOrigin' in button))
      return none();
    const origin = button.nativeOrigin;
    if (
      !isNativeButtonOrigin(origin) ||
      origin.ref !== raw.ref ||
      origin.kind !== raw.kind ||
      origin.role !== raw.role
    )
      return none();
    remaining.delete(button.id);
    if (raw.shortcut) decoded.add('m_hotkey');
    if (raw.sourceTiming) {
      for (const key of Object.keys(
        timingFields,
      ) as (keyof NativeButtonTiming)[])
        if (raw.sourceTiming[key] !== undefined) decoded.add(timingFields[key]);
    }
    const existing = origin.appearance;
    const restored: Record<string, unknown> = {};
    for (const key of Object.keys(
      paintFields,
    ) as (keyof NativeButtonAppearance)[]) {
      const field = paintFields[key];
      if (!pending.has(field) || current.has(field)) continue;
      const value = raw.appearance?.[key];
      if (existing?.[key] !== undefined) {
        if (!isDeepStrictEqual(existing[key], value)) return none();
      } else if (value !== undefined) restored[key] = value;
      if (value !== undefined) decoded.add(field);
    }
    if (Object.keys(restored).length)
      appearances.set(button.id, { ...existing, ...restored });
  }
  if (remaining.size) return none();
  for (const field of current) decoded.delete(field);
  return { decoded, appearances };
}
