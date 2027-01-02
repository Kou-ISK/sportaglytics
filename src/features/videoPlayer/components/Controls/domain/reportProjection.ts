import { numericReading } from '../../../../../shared/codeWindowScript/reportSlice';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { bindDirect, sameRecordingInputs } from './nativeLinks/direct';
import { resolveRecordingLayout } from './nativeRecordingEdges';

// Editing the chart and rendering the Report must bind the same verified
// names. Never reuse a previous binding after the expression changes.
export function reportProjection(
  layout: CodeWindowLayout,
  original?: CodeWindowLayout,
) {
  const evidence = layout.nativeDraft?.links.length
    ? (bindDirect(original, layout) ?? false)
    : !!original && sameRecordingInputs(original, layout);
  return resolveRecordingLayout(layout, [], undefined, [], [], evidence);
}

// Label mode has no authority to turn verified links into recording
// controls. Read just the measurements of inert output surfaces.
// Do not copy any actions, observers, state readers or shortcut mappings.
export function withLabelReadouts(
  layout: CodeWindowLayout | null,
  base: ReturnType<typeof resolveRecordingLayout>,
  direct?: import('./nativeLinks/direct').Direct,
) {
  if (
    !layout ||
    !direct ||
    direct.layout !== layout ||
    !layout.buttons.some(
      (b) =>
        b.nativeOrigin?.appearance?.showOutput === true &&
        b.nativeOrigin.role === 'unsupported' &&
        /\b(?:chart\s*\(|show\b)/i.test(b.scriptSource ?? ''),
    )
  )
    return base;

  const view = resolveRecordingLayout(layout, [], undefined, [], [], direct);
  const metrics = new Map(base.metrics);
  const slices = new Map(base.slices);
  const metricDisplays = new Set(base.metricDisplays);
  for (const b of layout.buttons) {
    const id = b.id;
    if (
      b.type !== 'native' ||
      b.nativeOrigin?.role !== 'unsupported' ||
      b.nativeOrigin.appearance?.showOutput !== true ||
      !base.unavailable.has(id) ||
      !view.unavailable.has(id) ||
      !view.metricDisplays?.has(id) ||
      metrics.has(id)
    )
      continue;
    const slice = view.slices?.get(id);
    if (slice && numericReading(slice)) {
      slices.set(id, slice);
      metricDisplays.add(id);
      continue;
    }
    const program = view.metrics?.get(id);
    if (!program || program.durationAction || program.countColor) continue;
    metrics.set(id, program);
    metricDisplays.add(id);
  }
  return metricDisplays.size === (base.metricDisplays?.size ?? 0)
    ? base
    : { ...base, metrics, slices, metricDisplays };
}
