import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from './codeWindowRuntimeFileGateway';

// Store only committed canvas edits, never a timeline, the original archive,
// input composition, or the recording engine's transient button state.
const key = (path: string) => 'cw-recovery-v1:' + path;
function serialize(layout: CodeWindowLayout) {
  return JSON.stringify(createCodeWindowFilePayload(layout));
}
export function recoverCanvas(path: string, base: CodeWindowLayout) {
  try {
    if (!path || base.nativeDraft?.isReadOnly) return;
    const raw = localStorage.getItem(key(path));
    if (!raw) return;
    const pair: unknown = JSON.parse(raw);
    if (
      !Array.isArray(pair) ||
      pair.length !== 2 ||
      pair[0] !== serialize(base)
    )
      return;
    const data: unknown = pair[1];
    if (
      isCodeWindowFilePayload(data) &&
      data.layout.id === base.id &&
      JSON.stringify(data.layout.nativeDraft) ===
        JSON.stringify(base.nativeDraft)
    )
      return data.layout;
  } catch {
    return;
  }
}
export function clearRecovery(path: string) {
  try {
    localStorage.removeItem(key(path));
    return true;
  } catch {
    return false;
  }
}
export function checkpointCanvas(
  path: string,
  base: CodeWindowLayout,
  layout: CodeWindowLayout,
) {
  if (!path || base.nativeDraft?.isReadOnly || layout.id !== base.id)
    return false;
  try {
    const baseline = serialize(base);
    const draft = createCodeWindowFilePayload(layout);
    if (!isCodeWindowFilePayload(draft)) return false;
    if (baseline === JSON.stringify(draft)) return clearRecovery(path);
    localStorage.setItem(key(path), JSON.stringify([baseline, draft]));
    return true;
  } catch {
    return false;
  }
}
