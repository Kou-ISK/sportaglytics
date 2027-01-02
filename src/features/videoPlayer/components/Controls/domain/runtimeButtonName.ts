import type { CodeWindowButton } from '../../../../../types/settings/coreTypes';
import {
  replaceTeamPlaceholderAliases,
  type TeamContext,
} from '../../../../../utils/teamPlaceholder';

/** Native strings are literals even when they resemble a local template.
 * For projected labels name is the group, labelValue is the visible value. */
export const runtimeButtonName = (
  button: Pick<CodeWindowButton, 'name' | 'nativeOrigin'>,
  context: TeamContext,
): string =>
  button.nativeOrigin
    ? button.name
    : replaceTeamPlaceholderAliases(button.name, context);

// Native observers and Report select rows by name even when no code is
// active. Compare the final team expansion before planning any writes.
export function shadowsImportedRow(
  button: CodeWindowButton,
  name: string,
  layout: { buttons: readonly CodeWindowButton[]; workingCanvasBaseHeight?: number } | null | undefined,
): boolean {
  // Explicit pair copies retain the old title and disable the original
  // component. Only a separate working canvas keeps both graphs live.
  return layout?.workingCanvasBaseHeight !== undefined &&
    !button.nativeOrigin && button.type === 'action' &&
    layout.buttons.some((other) =>
      other.nativeOrigin?.role === 'code' && other.name.trim() === name.trim(),
    );
}
