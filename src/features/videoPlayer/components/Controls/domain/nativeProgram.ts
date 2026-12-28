import { stateIndex } from '../../../../../shared/codeWindowScript/stateReferences';
import type { TextReader } from '../../../../../shared/codeWindowScript/buttonText';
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

// Cross-window readers and Inactive observers use the same reversible
// name/identifier pair. Do not expose a label, a computed title or a SHOW
// output from an unrelated control as the name of a recording.
export function fixedCodeNames(
  layout: CodeWindowLayout,
  allowed: (button: CodeWindowButton) => boolean,
): TextReader {
  const index = stateIndex(layout.buttons);
  const stable = staticStoredTitle(layout);
  return (kind, key, line) => {
    const button = kind === 'button-name' ? index.id.get(key)
      : kind === 'code-id' ? index.name.get(key) : undefined;
    const id = button?.scriptIdentifier;
    if (button && id?.trim() && id.length <= 4096 && !/[\\\x00-\x1f]/.test(id) &&
        index.id.get(id) === button && index.name.get(button.name) === button &&
        button.nativeOrigin?.role === 'code' && stable(button) && allowed(button)) {
      return { ok:true, value: kind === 'button-name' ? button.name : id };
    }
    return { ok:false, issue: { code:'unsupported', identifier:key, line } };
  };
}
