import type { ActivationRules } from '../../../../../shared/codeWindowScript/activationLabel';
import type { ActiveRecordingSession } from '../hooks/useActiveRecordings';

export function activationHint(rules: ActivationRules, active: readonly string[]): string {
  const items = rules.map(({ label, requires }) => {
    const text = label.group ? label.group + ' / ' + label.name : 'グループなし / ' + label.name;
    if (!requires) return text;
    return text + (requires.byName ? '（' : '（#') + requires.identifier +
      (active.includes(requires.buttonId) ? ' 記録中' : ' の記録開始待ち') + '）';
  });
  return '開始時に記録中のコードに追加：' + items.join('、');
}

/** Use the actual timeline owner's sessions, never the floating view's
 * last render. Each interval retains its own independent tracking IDs. */
export function applyActivationLabels(
  sessions: Record<string, ActiveRecordingSession>,
  scope: string,
  time: number,
  rules: ActivationRules,
  imported: (id: string) => boolean,
): Record<string, ActiveRecordingSession> {
  const targets = Object.entries(sessions).filter(([, { source, automatic }]) =>
    source?.scope === scope && imported(source.buttonId) &&
    (!automatic || automatic.deadline > time));
  const open = new Set(targets.filter(([, session]) => !session.automatic)
    .map(([, session]) => session.source?.buttonId));
  const writes = rules.filter(rule => !rule.requires || open.has(rule.requires.buttonId));
  if (!writes.length) return sessions;
  const next = { ...sessions };
  for (const [key, session] of targets) {
    const tracked = session.trackedLabels ?? [];
    const additions = writes.filter(({ label }) =>
      !tracked.some(t => t.trackingId === label.trackingId));
    if (additions.length)
      next[key] = { ...session, trackedLabels: [...tracked, ...additions.map(r => r.label)] };
  }
  return next;
}
