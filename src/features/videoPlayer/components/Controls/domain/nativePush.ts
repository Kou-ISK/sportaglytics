import { linkedLabel } from './linkedLabel';
import { readStateTerm } from '../../../../../shared/codeWindowScript/stateReferences';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';
import { isNativeButtonOrigin } from '../../../../../types/settings/nativeDraft';

export type PushRoute =
  | { source: 'code'; effect: 'activate' | 'deactivate'; targetId: string }
  | { source: 'code'; effect: 'activate-label'; targetId: string };

// Hudl PUSH BUTTON DOWN / UP, Example 2. The command acts on the button
// carrying the script. The ID inside the condition identifies the trigger.
// Only accept the complete immediate command. No statistical window form,
// delay, other branches, selection by name, or evaluation of arbitrary text.
function readPush(script: string) {
  if (script.length > 16_384) return;
  const lines = script.split(/\r\n?|\n/);
  if (lines.length > 128) return;
  const statements = lines
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('//'));
  if (statements.length !== 1) return;
  const start = /^if\s*\(/i.exec(statements[0]);
  if (!start) return;
  const guard = readStateTerm(statements[0].slice(start[0].length), new Map());
  if (
    guard?.term.by !== 'id' ||
    !guard.term.recording ||
    guard.operator !== ',' ||
    !/^[a-zA-Z0-9]+$/.test(guard.term.key)
  )
    return;
  const action = /^\s*push\s+button\s+(down|up)\s*\)$/i.exec(guard.rest);
  if (action)
    return { id: guard.term.key, down: action[1].toLowerCase() === 'down' };
}

/** Bind from authored fields each time. No persisted classification, numeric
 * link mapping, or effect on opening, re-rendering or restoring a document. */
export function bindNativePush(
  layout: CodeWindowLayout,
  direct: ReadonlyMap<string, CodeWindowButton>,
  blocked: (button: CodeWindowButton) => boolean,
): { routes: Map<string, PushRoute>; targets: Set<string> } {
  const routes = new Map<string, PushRoute>();
  const targets = new Set<string>();
  const draft = layout.nativeDraft;
  if (
    !draft ||
    !direct.size ||
    draft.omittedWindowFields.length ||
    draft.omittedButtonFields.length ||
    draft.omittedLinkFields.length ||
    draft.omittedScriptFields.length
  )
    return { routes, targets };

  const byId = new Map<string, CodeWindowButton | undefined>();
  const referenced = new Set<string>();
  const collisions = new Set<string>();
  const plans = [];
  for (const button of layout.buttons) {
    const id = button.scriptIdentifier;
    if (id) byId.set(id, byId.has(id) ? undefined : button);
    if (button.type !== 'native' || !button.scriptSource) continue;
    const push = readPush(button.scriptSource);
    if (!push) continue;
    plans.push({ button, push });
    if (referenced.has(push.id)) collisions.add(push.id);
    referenced.add(push.id);
  }
  function eligible(button: CodeWindowButton) {
    return (
      button.type === 'native' &&
      !blocked(button) &&
      button.id.trim() &&
      button.name.trim() &&
      !button.hotkey &&
      !button.copiedRecordingKey &&
      !button.copiedShortcutEvent &&
      isNativeButtonOrigin(button.nativeOrigin)
    );
  }
  function manual(button: CodeWindowButton) {
    const candidate = direct.get(button.id);
    return (
      eligible(button) &&
      button.nativeOrigin?.role === 'code' &&
      candidate?.type === 'action' &&
      candidate.recordingMode === undefined
    );
  }
  for (const { button, push } of plans) {
    const source = byId.get(push.id);
    const label =
      push.down && eligible(button) && linkedLabel(direct.get(button.id));
    if (
      !source ||
      source.scriptSource !== undefined ||
      collisions.has(push.id) ||
      !manual(source) ||
      (!label && (source.name === button.name || !manual(button)))
    )
      continue;
    const target = button.scriptIdentifier;
    if (target && (byId.get(target) !== button || referenced.has(target)))
      continue;
    routes.set(source.id, {
      source: 'code',
      effect: label ? 'activate-label' : push.down ? 'activate' : 'deactivate',
      targetId: button.id,
    });
    targets.add(button.id);
  }
  return { routes, targets };
}
