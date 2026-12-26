import { getDueAutomaticRecordingEnd } from './automaticRecording';
import type { ActivationRules } from '../../../../../shared/codeWindowScript/activationLabel';
import type { ActiveRecordingSession } from '../hooks/useActiveRecordings';

export function activationHint(rules: ActivationRules, active: readonly string[]): string {
  const items = rules.map(({ label, requires }) => {
    const text = label.group ? label.group + ' / ' + label.name : 'グループなし / ' + label.name;
    if (!requires) return text;
    return text + requires.map(ref => {
      const prefix = (ref.byName ? '（' : '（#') + ref.identifier;
      const on = active.includes(ref.buttonId);
      const status = ref.recording
        ? on ? ' 記録中' : ' の記録開始待ち'
        : on ? ' の記録終了待ち' : ' 停止中';
      return prefix + status + '）';
    }).join('');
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
  duration?: number,
  held: readonly string[] = [],
): Record<string, ActiveRecordingSession> {
  const targets = Object.entries(sessions).filter(([, session]) =>
    session.source?.scope === scope && imported(session.source.buttonId) &&
    getDueAutomaticRecordingEnd(session, time, duration) === null);
  // The automatic completion effect may still be pending. The interval
  // is already closed at its deadline, both as a condition and as a target.
  const open = new Set(targets.map(([, session]) => session.source?.buttonId));
  for(const id of held) open.add(id);
  const writes = rules.filter(rule => !rule.requires ||
    rule.requires.every(ref => open.has(ref.buttonId) === ref.recording));
  if (!writes.length) return sessions;
  const next = { ...sessions };
  for (const [key, session] of targets) {
    if (session.labelGate==='blocked') continue;
    const tracked = session.trackedLabels ?? [];
    const additions = writes.filter(({ label }) =>
      !tracked.some(t => t.trackingId === label.trackingId));
    if (additions.length)
      next[key] = { ...session, trackedLabels: [...tracked, ...additions.map(r => r.label)] };
  }
  return next;
}
