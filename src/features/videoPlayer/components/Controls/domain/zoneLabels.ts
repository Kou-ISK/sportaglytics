import { stateIndex } from '../../../../../shared/codeWindowScript/stateReferences';
import { parsePhaseTitle, parseZoneLabel } from '../../../../../shared/codeWindowScript/zoneLabel';
import { isNativeButtonOrigin } from '../../../../../types/settings/nativeDraft';
import type { CodeWindowButton, CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import type { PeriodReading } from '../../../../../types/ipc/codingPanelWindow';

type ZonePlan = {
  marker: string; tick: string; zone: CodeWindowButton; group: CodeWindowButton;
  phases: { label: string; code: CodeWindowButton }[];
};

export function zonePlans(layout: CodeWindowLayout) {
  const index = stateIndex(layout.buttons).id;
  const plans = new Map<string, ZonePlan>();
  for (const b of layout.buttons) {
    if (b.type !== 'native' || b.nativeOrigin?.role !== 'label' || !b.scriptSource) continue;
    const plan = parseZoneLabel(b.scriptSource);
    if (!plan) continue;
    const zone = index.get(plan.zone), group = index.get(plan.group);
    if (!zone || !group?.scriptSource) continue;
    const phases = parsePhaseTitle(group.scriptSource, plan.marker)?.flatMap(({id, label}) => {
      const code = index.get(id);
      return code ? [{code, label}] : [];
    });
    if (phases?.length === 2) plans.set(b.id, { ...plan, zone, group, phases });
  }
  return plans;
}

// An isolated, non-interactive title projection. Unknown button kinds
// acquire neither a recording role nor a state, shortcut or link.
export function zoneEffects(
  plan: ZonePlan,
  reading: PeriodReading | undefined,
  active: ReadonlySet<string>,
  blocked: (b: CodeWindowButton) => boolean,
  stored: boolean,
  readableCode: (b: CodeWindowButton) => boolean,
) {
  const { group, zone, phases } = plan;
  const origin = group.nativeOrigin;
  if (!stored || zone.name.length > 1024 || group.type !== 'native' ||
      !isNativeButtonOrigin(origin) || origin.role !== 'unsupported' ||
      blocked(group) || active.has(group.id) || group.hotkey || group.copiedRecordingKey ||
      group.copiedShortcutEvent || origin.shortcut || origin.shortcutReadStatus === 'unreadable' ||
      origin.secondaryName || origin.applyLabelBeforeDeactivations ||
      origin.sourceTiming?.customLeadEnabled || origin.sourceTiming?.lagEnabled ||
      phases.some(({code}) => !readableCode(code) || code.scriptSource ||
        !code.name.trim() || code.name.length > 1024)) return;
  const selected = phases.filter(({code}) => active.has(code.id));
  if (selected.length !== 1 || !reading?.phaseCounts || !Number.isSafeInteger(reading.count + 1))
    return { inactiveState: { writesValue: true, writesGroup: true } };
  const phase = selected[0];
  return {
    rename: (reading.count + 1) + '. ' + zone.name,
    renameGroup: phase.code.name + ' ' + reading.phaseCounts[phases.indexOf(phase)],
    stateDependent: true as const,
  };
}
