import type { CodeWindowButton, CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { isNativeButtonOrigin } from '../../../../../types/settings/nativeDraft';
import { literalRecordingProgram } from './nativeProgram';
import { reportWindowFields } from './countBindings';
import { bindActivationLabels } from '../../../../../shared/codeWindowScript/activationLabel';

// Only expose passive *reads*. A script that matches an Inactive example is
// not proof of its button role. Never route a press or produce a label here.
export function nativeDisplays(
  layout: CodeWindowLayout,
  blocked: (button: CodeWindowButton) => boolean,
  direct: ReadonlyMap<string, CodeWindowButton>,
  active: ReadonlySet<string>,
) {
  const draft = layout.nativeDraft;
  if (!draft || !layout.buttons.some(b => b.nativeOrigin?.role === 'unsupported' &&
      b.scriptSource && (b.nativeOrigin.appearance?.showOutput === true ||
        /\b(?:add\s+label|number|length)\b/i.test(b.scriptSource)))) return;
  if (!literalRecordingProgram(layout) || !reportWindowFields(draft) ||
      draft.omittedButtonFields.includes('m_hotkey') || layout.splitByTeam) return;
  const counts = new Map<string, number>();
  const controls = new Map<string, string>();
  const refs = new Set<number>();
  const surfaces = new Set<string>();
  const hints = new Map<string, string>();
  for (const b of layout.buttons) {
    const key = b.scriptIdentifier;
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
    const origin = b.nativeOrigin;
    if (b.type !== 'native' || !origin || !isNativeButtonOrigin(origin) ||
        refs.has(origin.ref) || origin.scriptRegularExpression !== false) return;
    refs.add(origin.ref);
    if (!b.id || blocked(b) || b.copiedRecordingKey || b.copiedShortcutEvent ||
        b.workingShortcut) continue;
    if (key && origin.role === 'code' && direct.get(b.id)?.type === 'action' &&
        (b.scriptSource === undefined || b.scriptSource === '')) controls.set(key, b.id);
    // Narrow the accepted input shape only. Do not decode this integer as
    // a role, create an Inactive control, or infer any other action type.
    if (origin.role !== 'unsupported' || origin.kind !== 2 || origin.actionTypeRaw !== 0 ||
        b.hotkey || origin.shortcut || origin.shortcutReadStatus === 'unreadable' ||
        origin.secondaryName || origin.applyLabelBeforeDeactivations ||
        origin.sourceTiming?.customLeadEnabled || origin.sourceTiming?.lagEnabled ||
        active.has(b.id)) continue;
    surfaces.add(b.id);
  }
  for (const b of layout.buttons) {
    if (!surfaces.has(b.id) || !b.scriptSource ||
        (b.scriptIdentifier ? counts.get(b.scriptIdentifier) !== 1 : !b.name?.trim())) continue;
    const result = bindActivationLabels(
      b.scriptSource, b.scriptIdentifier ?? '', controls, counts, undefined,
      { controls: new Map(), index: new Map(), self: b.name, passive: true },
    );
    if (!result?.ok || result.feedback || !result.value.length ||
        result.value.some(rule => !rule.requires?.length ||
          rule.requires.some(ref => ref.byName || !ref.recording))) continue;
    const matches = result.value.filter(rule =>
      rule.requires?.every(ref => active.has(ref.buttonId)));
    hints.set(b.id, 'ラベル条件 ' + matches.length + '/' + result.value.length +
      ' 件が一致。純正ボタンの種類を確認できないため自動付与は停止しています。');
  }
  return { surfaces, hints };
}
