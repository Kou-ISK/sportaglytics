import type { CodeWindowLayout } from '../../types/settings/coreTypes';
/** A mixed/legacy copy is not evidence of a disabled expression flag.
 * Require an explicit literal on every native button if the field occurs. */
export function literalRecordingProgram(layout: CodeWindowLayout): boolean {
  const draft = layout.nativeDraft;
  if (!draft || draft.omittedLinkFields.length) return false;
  const fields = draft.omittedScriptFields;
  if (
    fields.length &&
    (fields.length !== 1 || fields[0] !== 'script_regular_expression')
  )
    return false;
  const flagged =
    fields.length > 0 ||
    layout.buttons.some(
      (b) =>
        b.type === 'native' &&
        b.nativeOrigin?.scriptRegularExpression !== undefined,
    );
  return (
    !flagged ||
    layout.buttons.every(
      (b) =>
        b.type !== 'native' ||
        b.nativeOrigin?.scriptRegularExpression === false,
    )
  );
}
