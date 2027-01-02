import { readStateDeclaration, readStateTerm, type StateReference } from './stateReferences';

type PushClause = { reference: StateReference; down: boolean; seconds: number };

/** Hudl PUSH BUTTON DOWN / UP, example 2. Each whole IF acts on the
 * button carrying the script. No substitutions, loops or partial programs. */
export function readPushProgram(
  script: string,
  nativeState = false,
  onTimerGuard?: (reference: StateReference) => void,
): readonly PushClause[] | undefined {
  if (script.length > 16_384) return;
  const lines = script.split(/\r\n?|\n/);
  if (lines.length > 128) return;
  const aliases = new Map<string, StateReference>();
  const declared = new Set<string>();
  const used = new Set<string>();
  const clauses: PushClause[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('//')) continue;
    const state = readStateDeclaration(line);
    if (state) {
      const name = state.variable.toUpperCase();
      if (clauses.length || declared.size >= 32 || declared.has(name)) return;
      aliases.set(state.variable, state.reference);
      declared.add(name);
      continue;
    }
    const start = /^if\s*\(/i.exec(line);
    if (!start || clauses.length >= 32) return;
    const guard = readStateTerm(line.slice(start[0].length), aliases, undefined, nativeState);
    if (
      !guard || !guard.term.recording || guard.operator !== ',' ||
      (guard.term.by === 'id' && !/^[a-zA-Z0-9_]+$/.test(guard.term.key))
    ) return;
    if (guard.variable) used.add(guard.variable);
    // Even an invalid timer must veto siblings of its resolved trigger.
    // This callback collects dependencies only. It never schedules work.
    if (/^\s*push\s+button\s+(?:down|up)\s+with\s+delay\b/i.test(guard.rest))
      onTimerGuard?.(guard.term);
    const action =
      /^\s*push\s+button\s+(down|up)(?:\s+with\s+delay\s+((?:0|[1-9][0-9]{0,4})(?:\.\d{1,6})?))?\s*\)$/i.exec(guard.rest);
    if (!action) return;
    const seconds = Number(action[2] ?? 0);
    if ((action[2] !== undefined && seconds === 0) || seconds > 86400) return;
    clauses.push({ reference: guard.term, down: action[1].toLowerCase() === 'down', seconds });
  }
  // Scheduling is defined only for a single trigger. Never race a
  // delayed start against a separate stop or reuse a stale reservation.
  if (!clauses.length || used.size !== declared.size ||
      (clauses.length > 1 && clauses.some(c => c.seconds))) return;
  return clauses;
}
