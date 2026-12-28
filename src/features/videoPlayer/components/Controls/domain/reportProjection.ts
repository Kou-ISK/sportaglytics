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
