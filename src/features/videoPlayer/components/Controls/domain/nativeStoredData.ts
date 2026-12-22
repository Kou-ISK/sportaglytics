import type { NativeRgba } from '../../../../../types/settings/nativeAppearance';
import type { CodeWindowButton, CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { isNativeButtonOrigin } from '../../../../../types/settings/nativeDraft';
import { onlyChangesBackground } from '../../../../../shared/codeWindowScript/buttonPresentation';
import { opaquePaletteColor } from '../../../../../shared/codeWindowScript/textProgram';
import { nativeShortcutIssue } from './nativeRecordingButton';

/** Data in the authored document, never an input role. Resolve only direct
 * values. In particular a paint instruction cannot itself supply a swatch. */
export function bindNativeStoredData(
  layout: CodeWindowLayout,
  blocked: (button: CodeWindowButton) => boolean,
  active: ReadonlySet<string>,
  plainFill: (button: CodeWindowButton) => NativeRgba | undefined,
) {
  const draft = layout.nativeDraft;
  if (!draft || draft.omittedScriptFields.length || draft.omittedLinkFields.length) return;
  const missingKeys = draft.omittedButtonFields.includes('m_hotkey');
  const incompleteFill = draft.omittedButtonFields.some(k =>
    ['m_backgroundColor.cw', 'm_backgroundCGImage', 'm_buttonOpacity'].includes(k));
  const byId = new Map<string, CodeWindowButton | null>();
  for (const b of layout.buttons) {
    const id = b.scriptIdentifier;
    if (id) byId.set(id, byId.has(id) ? null : b);
  }
  const allowed = (b: CodeWindowButton) => {
    const o = b.nativeOrigin;
    return b.type === 'native' && o?.role === 'unsupported' &&
      !blocked(b) && !active.has(b.id) && !o.shortcut && !nativeShortcutIssue(o, missingKeys) &&
      !b.hotkey && !b.copiedShortcutEvent && !b.copiedRecordingKey &&
      b.name.trim().length > 0 && b.name.length <= 4096 && !/[\\\x00-\x1f]/.test(b.name) &&
      isNativeButtonOrigin(o);
  };
  const swatches = new Map<string, NativeRgba>();
  const names = new Set<string>();
  for (const [id, b] of byId) {
    if (!b || !allowed(b) || b.scriptSource !== undefined) continue;
    names.add(id);
    // A stored secondary title, label routing, or enabled timing can
    // describe an interactive control. Never promote that to a swatch.
    const o = b.nativeOrigin!;
    if (o.secondaryName || o.applyLabelBeforeDeactivations !== undefined ||
        o.sourceTiming?.customLeadEnabled || o.sourceTiming?.lagEnabled || o.sourceTiming?.lagReactive) continue;
    const a = o.appearance;
    if (!incompleteFill && a && !a.image && (a.opacity ?? 1) === 1 && a.fill && opaquePaletteColor(a.fill))
      swatches.set(id, a.fill);
  }
  // Validate after collecting every static color. No chaining or recursion.
  const staticColor = (key: string) => {
    const target = byId.get(key);
    if (!target || blocked(target)) return;
    return opaquePaletteColor(swatches.get(key) ?? plainFill(target));
  };
  for (const [id, b] of byId) {
    if (b?.scriptSource && allowed(b) &&
        onlyChangesBackground(b.scriptSource, staticColor))
      names.add(id);
  }
  return (b: CodeWindowButton) => {
    const id = b.scriptIdentifier;
    if (id && byId.get(id) === b && names.has(id)) return { fill: swatches.get(id) };
  };
}
