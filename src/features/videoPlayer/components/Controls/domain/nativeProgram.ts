import type { CodeWindowButton, CodeWindowLayout } from '../../../../../types/settings/coreTypes';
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
  if (fields.length === 0 && (flag === undefined || flag === false)) return;
  if (
    fields.length === 1 &&
    fields[0] === 'script_regular_expression' &&
    flag === false
  )
    return;
  return source;
}

/** A mixed/legacy copy is not evidence of a disabled expression flag.
 * Require an explicit literal on every native button if the field occurs. */
export function literalRecordingProgram(layout: CodeWindowLayout): boolean {
  const draft = layout.nativeDraft;
  if (!draft || draft.omittedLinkFields.length) return false;
  const fields = draft.omittedScriptFields;
  if (fields.length && (fields.length !== 1 || fields[0] !== 'script_regular_expression'))
    return false;
  const flagged = fields.length > 0 || layout.buttons.some(b =>
    b.type === 'native' && b.nativeOrigin?.scriptRegularExpression !== undefined);
  return !flagged || layout.buttons.every(b =>
    b.type !== 'native' || b.nativeOrigin?.scriptRegularExpression === false);
}

/** The input grammar must be the same for recording, static ID bindings and
 * picture layers. Legacy documents with no flag keep their existing scope.
 * For the explicit variant require the whole document, not just the reader,
 * to be accounted for before granting any new reference. */
export function nativeBindingScope(layout: CodeWindowLayout): boolean {
  const draft = layout.nativeDraft;
  if (!draft || !literalRecordingProgram(layout)) return false;
  return !draft.omittedScriptFields.length ||
    (!draft.omittedButtonFields.length && !draft.omittedWindowFields.length);
}
