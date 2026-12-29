import { isNativeButtonOrigin } from '../../../../../types/settings/nativeDraft';
import type { CodeWindowButton, CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { literalRecordingProgram } from './nativeProgram';

// Structural metadata in the raw profile. Nothing beneath the referenced
// dictionaries is dereferenced for a preview. In particular, a saved URL
// never triggers a read. Dynamic or incomplete naming disables this path.
const ancillary = new Set([
  'm_showLiveTranscription:0', 'm_showLiveTranscriptionOnActivation:0',
  'm_instanceSharingEnabled:0', 'm_textOffset.cg:8>d', 'm_autoloadRenames:0',
  'm_autoloadRenamesURL:8>d', 'm_renames.v2:8>d', 'm_actionType:1', 'chart:8>d',
]);

// A valid shape describes provenance only. Each input or output still
// needs its own independent role, graph and program checks.
export function literalSurfaces(layout: CodeWindowLayout) {
  const draft = layout.nativeDraft;
  const profile = draft?.archiveProfile;
  if (!draft || !profile || layout.splitByTeam ||
      profile.payload !== 'raw' || profile.documentVersion !== '1.0.1' ||
      profile.outerVersion !== 100000 || profile.innerVersion !== 100000 ||
      profile.issues.some(x => x !== 'field' && x !== 'envelope') ||
      !literalRecordingProgram(layout)) return;
  const wrappers = profile.shapes.filter(shape => shape.role === 'wrapper');
  if (wrappers.length !== 1 || wrappers[0].classes.join('/') !== 'x38101746/NSObject') return;
  const omitted = new Set(draft.omittedButtonFields);
  const names = [...omitted].some(k =>
    k === 'm_autoloadRenames' || k === 'm_autoloadRenamesURL' || k === 'm_renames.v2');
  const observed = new Set<string>();
  const surfaces = new Set<number>();
  const labels = new Set<number>();
  const scripts = new Set<number>();
  for (const shape of profile.shapes) {
    if (['code', 'label', 'other'].includes(shape.role)) {
      if (shape.classes.join('/') !== 'CWButton/NSObject') return;
      for (const field of shape.fields) {
        const key = field.split(':')[0];
        if (!omitted.has(key)) continue;
        if (!ancillary.has(field)) return;
        observed.add(key);
      }
    }
    if (shape.role === 'label' && shape.fields.includes('m_actionType:1') &&
        shape.fields.includes('m_codeButtonType:1'))
      for (const ref of shape.refs) labels.add(ref);
    if (shape.role === 'other' && shape.classes.join('/') === 'CWButton/NSObject' &&
        shape.fields.includes('m_actionType:1') && shape.fields.includes('m_codeButtonType:1'))
      for (const ref of shape.refs) surfaces.add(ref);
    if (shape.role === 'script' &&
        shape.classes.join('/') === 'script_data_threads_SJ/script_data_SJ/NSObject' &&
        shape.fields.includes('script_regular_expression:0'))
      for (const ref of shape.refs) scripts.add(ref);
  }
  if (observed.size !== omitted.size) return;
  const refs = new Set<number>();
  for (const b of layout.buttons) {
    const o = b.nativeOrigin;
    if (b.type !== 'native' || !isNativeButtonOrigin(o) || refs.has(o.ref) ||
        o.scriptRegularExpression !== false || o.actionTypeRaw === 'unreadable' ||
        ((names || o.autoloadRenamesRaw !== undefined) && o.autoloadRenamesRaw !== false)) return;
    refs.add(o.ref);
  }
  return {surfaces, labels, scripts};
}

// Only for optional read-only Report controls, never for keyboard, state,
// links, label writes or recording. The archive shape describes where
// the data came from. It cannot by itself authorize a command.
export function archivedReportControls(layout: CodeWindowLayout) {
  const checked = literalSurfaces(layout);
  if (!checked) return;
  const {surfaces, scripts}=checked;
  return (b: CodeWindowButton, slot: 0 | 1, surface: 2 | 3 = 3): boolean => {
    const o = b.nativeOrigin;
    return !!o && o.role === 'unsupported' && o.kind === surface && o.actionTypeRaw === slot &&
      o.chartRaw !== 'unreadable' && surfaces.has(o.ref) && scripts.has(o.ref) &&
      !b.hotkey && !b.copiedShortcutEvent && !b.copiedRecordingKey && !b.workingShortcut &&
      !o.shortcut && o.shortcutReadStatus !== 'unreadable' &&
      !o.applyLabelBeforeDeactivations && !o.secondaryName &&
      !o.sourceTiming?.customLeadEnabled && !o.sourceTiming?.lagEnabled;
  };
}
