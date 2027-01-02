import { validWorkingShortcut } from '../../../../../types/settings/workingShortcut';
import {reserveObserver} from './passiveLabels';
import { readHighlight } from '../../../../../shared/codeWindowScript/activeCodeColor';
import type { CodeWindowButton, CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { isNativeButtonOrigin } from '../../../../../types/settings/nativeDraft';
import { fixedCodeNames, literalRecordingProgram } from './nativeProgram';
import { reportWindowFields } from './countBindings';
import { archivedReportControls } from './archivedReportControls';
import type { ActivationRules } from '../../../../../shared/codeWindowScript/activationLabel';
import { bindActivationLabels } from '../../../../../shared/codeWindowScript/activationLabel';

// Presentation does not grant a press. A separate, narrow, whole-program
// check below is required for automatic labels.
export function nativeDisplays(
  layout: CodeWindowLayout,
  blocked: (button: CodeWindowButton) => boolean,
  direct: ReadonlyMap<string, CodeWindowButton>,
  active: ReadonlySet<string>,
  palette?: (id: string) => string | undefined,
  exclusive?: ReadonlySet<string>,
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
    if (exclusive?.has(b.id)) {
      if (key) controls.set(key, b.id);
      continue;
    }
    if (!b.id || blocked(b) || b.copiedRecordingKey || b.copiedShortcutEvent ||
        (origin.role === 'code' ? !validWorkingShortcut({...b}) : b.workingShortcut)) continue;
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
  const accepted = archivedReportControls(layout);
  // Code & Report Events: an independent, palette-backed self-highlight
  // and a separate positive ADD LABEL reader must agree on the same ID.
  // The slot number and STATE syntax in isolation grant no press.
  const candidates = new Map<string, string>();
  const idleColors = new Map<string, string>();
  const names = new Set<string>();
  const duplicates = new Set<string>();
  for (const b of layout.buttons) {
    if (names.has(b.name)) duplicates.add(b.name);
    names.add(b.name);
  }
  for (const b of layout.buttons) {
    const id = b.scriptIdentifier;
    if (!id || counts.get(id) !== 1 || !b.name.trim() || duplicates.has(b.name) ||
        !b.scriptSource || !accepted?.(b, 1) || blocked(b) ||
        b.nativeOrigin?.appearance?.image) continue;
    const highlight = readHighlight(b.scriptSource);
    if (!highlight) continue;
    const idle = highlight.idle && palette?.(highlight.idle.id);
    if (highlight.idle && (!idle || idle === 'transparent')) continue;
    const fill = palette?.(highlight.active.id);
    if (!fill || fill === 'transparent') continue;
    candidates.set(b.id, fill);
    if (idle) idleColors.set(b.id, idle);
    controls.set(id, b.id);
  }
  const titles = fixedCodeNames(layout, b => (!b.scriptSource || !!exclusive?.has(b.id)) &&
    !!b.scriptIdentifier && controls.get(b.scriptIdentifier) === b.id);
  const programs = new Map<string, ActivationRules>();
  for (const b of layout.buttons) {
    if (!surfaces.has(b.id) || !b.scriptSource ||
        (b.scriptIdentifier ? counts.get(b.scriptIdentifier) !== 1 : !b.name?.trim())) continue;
    const result = bindActivationLabels(
      b.scriptSource, b.scriptIdentifier ?? '', controls, counts, titles,
      { controls: new Map(), index: new Map(), self: b.name, passive: true, nativeState: true },
    );
    if (!result?.ok || result.feedback || !result.value.length ||
        result.value.some(rule => !rule.requires?.length ||
          rule.requires.some(ref => ref.byName || (!ref.recording && !ref.valueInput && !ref.partition)))) continue;
    if (b.scriptIdentifier?.trim() && accepted?.(b,0,2) && !b.workingShortcut)
      programs.set(b.id,result.value);
    const matches = result.value.filter(rule =>
      rule.requires?.every(ref => active.has(ref.buttonId) === ref.recording));
    hints.set(b.id, 'ラベル条件 ' + matches.length + '/' + result.value.length +
      ' 件が一致。純正ボタンの種類を確認できないため自動付与は停止しています。');
  }
  function automatic(reserved: ReadonlySet<string>) {
    // Code & Report Events and ADD LABEL_IN_GROUP. Require a complete
    // literal observer, explicit positive Code IDs and an intact family.
    // Only verified exclusive Code states may join. No competing writes.
    if (!programs.size || !draft || (draft.links.length && !exclusive) || layout.buttonLinks?.length ||
        new Set(layout.buttons.map(b => b.id)).size !== layout.buttons.length) return;
    const codes = new Set<string>();
    for (const b of layout.buttons) {
      if (b.nativeOrigin?.role === 'code') {
        if ((!exclusive?.has(b.id) && (blocked(b) || direct.get(b.id)?.type !== 'action' || b.scriptSource)) ||
            b.copiedRecordingKey || b.copiedShortcutEvent || !validWorkingShortcut({...b})) return;
        codes.add(b.id);
      }
      if (b.scriptSource && /\badd\s+label\b/i.test(b.scriptSource) && !programs.has(b.id) && !exclusive?.has(b.id)) return;
    }
    if (!codes.size) return;
    // A joined condition may read a verified switch, never establish it.
    // Collect independent witnesses first, regardless of button/line order.
    const ids = new Set(reserved);
    const toggles = new Map<string, string>();
    const joined = new Set<string>();
    for (const rules of programs.values()) {
      if (!reserveObserver(rules,ids,id=>candidates.has(id)))return;
      for (const {requires} of rules) {
        if(!requires)return;
        for (const ref of requires) {
          if (codes.has(ref.buttonId)) continue;
          const fill = candidates.get(ref.buttonId);
          if (!fill) return;
          if (requires.length > 1) joined.add(ref.buttonId);
          else {
            if (toggles.has(ref.buttonId)) return;
            toggles.set(ref.buttonId, fill);
          }
        }
      }
    }
    for (const id of joined) if (!toggles.has(id)) return;
    // An idle color alone never admits an action. Only emit resolved colors
    // for switches independently witnessed by a complete observer program.
    const idleFills = new Map([...idleColors].filter(([id]) => toggles.has(id)));
    return {codes, programs, toggles, idleFills};
  }
  const stateOutput = (b: CodeWindowButton) => surfaces.has(b.id) &&
    b.nativeOrigin?.appearance?.showOutput === true && accepted?.(b,0,2);
  return { surfaces, hints, automatic, stateOutput };
}
