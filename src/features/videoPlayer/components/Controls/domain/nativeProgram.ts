import {literalRecordingProgram} from '../../../../../shared/codeWindowScript/literalRecordingProgram';
export {literalRecordingProgram};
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

/** The input grammar must be the same for recording, static ID bindings and
 * picture layers. Legacy documents with no flag keep their existing scope.
 * For the explicit variant require the whole document, not just the reader,
 * to be accounted for before granting any new reference. */
export function nativeBindingScope(layout: CodeWindowLayout): boolean {
  const draft = layout.nativeDraft;
  if (!draft || !literalRecordingProgram(layout)) return false;
  return !draft.omittedScriptFields.length ||
    (!hasLegacyRecordingOmissions(layout) && !draft.omittedWindowFields.length);
}

// Display support must not implicitly opt an archived document into the
// older whole-document PUSH, reference or classified-edge binders. The
// separate, profile-checked direct reader has its own eligibility rules.
export function hasLegacyRecordingOmissions(layout: CodeWindowLayout): boolean {
  if (layout.nativeDraft?.omittedButtonFields.length) return true;
  return layout.buttons.some(({ nativeOrigin }) => {
    const style = nativeOrigin?.appearance;
    return style?.showOutput !== undefined ||
      style?.defaultOutput !== undefined || style?.outputText !== undefined;
  });
}

// Autoloaded names are external data, never a reason to resolve a URL or
// to substitute an old display name for the current recording identity.
export function staticStoredTitle(layout: CodeWindowLayout) {
  const hasRenameFields = layout.nativeDraft?.omittedButtonFields.some(key =>
    ['m_autoloadRenames', 'm_autoloadRenamesURL', 'm_renames.v2'].includes(key));
  return (button: CodeWindowButton) => {
    const mode = button.nativeOrigin?.autoloadRenamesRaw;
    return mode === false || (mode === undefined && !hasRenameFields);
  };
}
