import { executionSource } from './nativeProgram';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';
import { isNativeButtonOrigin } from '../../../../../types/settings/nativeDraft';
import { isNativeRgba } from '../../../../../types/settings/nativeAppearance';
import { opaquePaletteColor } from '../../../../../shared/codeWindowScript/textProgram';
import type { CountSources } from '../../../../../shared/codeWindowScript/countColor';
import type { ReportMetric } from '../../../../../shared/codeWindowScript/reportMetric';
import {
  evaluateMetric,
  type MetricValue,
} from '../../../../../shared/codeWindowScript/metricValue';

/** A color is read-only data. No role is inferred from a palette, a
 * display-only program or a numeric kind. A row must already be recordable. */
export function bindCountColorSources(
  layout: CodeWindowLayout,
  blocked: (b: CodeWindowButton) => boolean,
  selfCounts: ReadonlySet<string>,
): CountSources | undefined {
  if (
    !layout.nativeDraft ||
    layout.nativeDraft.omittedButtonFields.some((key) =>
      [
        'm_backgroundColor.cw',
        'm_backgroundCGImage',
        'm_buttonOpacity',
      ].includes(key),
    )
  )
    return;
  const unique = new Map<string, CodeWindowButton | null>();
  for (const b of layout.buttons) {
    const id = b.scriptIdentifier;
    if (id) unique.set(id, unique.has(id) ? null : b);
  }
  const rows = new Map<string, { name: string; buttonId: string }>();
  const colors = new Map<string, string>();
  for (const [id, b] of unique) {
    if (!b || b.type !== 'native' || blocked(b)) continue;
    const origin = b.nativeOrigin;
    if (
      !origin ||
      !isNativeButtonOrigin({
        ref: origin.ref,
        kind: origin.kind,
        role: origin.role,
      })
    )
      continue;
    if (selfCounts.has(b.id)) rows.set(id, { name: b.name, buttonId: b.id });
    const appearance = origin.appearance;
    if (
      executionSource(b, layout.nativeDraft) !== undefined ||
      !appearance ||
      appearance.image ||
      (appearance.opacity ?? 1) !== 1 ||
      !isNativeRgba(appearance.fill)
    )
      continue;
    const fill =
      appearance.fill.a === 0
        ? 'transparent'
        : opaquePaletteColor(appearance.fill);
    if (fill) colors.set(id, fill);
  }
  return { row: (id) => rows.get(id), color: (id) => colors.get(id) };
}

/** The floating window already receives the committed self counts together.
 * Keep the same display semantics as Report and never substitute missing = 0. */
export function liveCountColor(
  program: ReportMetric | undefined,
  counts: ReadonlyMap<string, number>,
): MetricValue | undefined {
  const bands = program?.countColor;
  if (!bands || !program) return;
  const total = counts.get(bands.total);
  const part = counts.get(bands.part);
  if (total === undefined || part === undefined)
    return { value: null, display: '未接続' };
  return evaluateMetric(program, (term) =>
    term === program.operations[0] ? total : part,
  );
}

// A saved chart may refer to a local swatch by button ID. Resolve only
// static colours from a unique, input-free Inactive surface. Never use
// these authors' IDs in imported formulae or for a recording state.
export function chartPalette(
  layout: CodeWindowLayout,
  blocked: (b: CodeWindowButton) => boolean,
): CountSources | undefined {
  if (layout.nativeDraft || layout.buttons.some((b) => b.nativeOrigin)) return;
  const colors = new Map<string, string | undefined>();
  for (const button of layout.buttons) {
    const id = button.scriptIdentifier;
    if (!id) continue;
    const valid =
      !colors.has(id) &&
      !blocked(button) &&
      button.type === 'inactive' &&
      !button.scriptSource?.trim() &&
      !button.hotkey &&
      !button.workingShortcut &&
      !button.copiedRecordingKey &&
      !button.copiedShortcutEvent &&
      button.color &&
      /^#[a-f0-9]{6}$/i.test(button.color);
    colors.set(id, valid ? button.color : undefined);
  }
  return { row: () => undefined, color: (id) => colors.get(id) };
}
