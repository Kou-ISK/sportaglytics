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
