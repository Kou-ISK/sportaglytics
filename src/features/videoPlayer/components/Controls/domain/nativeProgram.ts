import type { CodeWindowButton } from '../../../../../types/settings/coreTypes';
import type { NativeDraft } from '../../../../../types/settings/nativeDraft';

/** A zero-length script is data on disk. Only omit it from an evaluation
 * input when the script dictionary contains no other unresolved command.
 * Never trim comments/whitespace or infer a missing flag on an older copy. */
export function executionSource(
  button: CodeWindowButton,
  draft?: NativeDraft,
): string | undefined {
  const source = button.scriptSource;
  if (
    source !== '' ||
    !draft ||
    button.type !== 'native' ||
    !button.nativeOrigin
  )
    return source;
  const flag = button.nativeOrigin.scriptRegularExpression;
  const fields = draft.omittedScriptFields;
  if (fields.length === 0 && flag === undefined) return;
  if (
    fields.length === 1 &&
    fields[0] === 'script_regular_expression' &&
    flag === false
  )
    return;
  return source;
}
