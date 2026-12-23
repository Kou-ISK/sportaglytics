import {
  replaceTeamPlaceholderAliases,
  type TeamContext,
} from '../../../../utils/teamPlaceholder';
import type { CodeWindowLayout } from '../../../../types/settings/coreTypes';

export type ActionLink = {
  from: string;
  to: string;
  type: 'exclusive' | 'deactivate' | 'activate';
};

export type EffectiveLink = {
  from: string;
  to: string;
  type: 'exclusive' | 'deactivate' | 'activate';
  fromId?: string;
  toId?: string;
};

const isSupportedLink = (type: unknown): type is EffectiveLink['type'] =>
  type === 'activate' || type === 'deactivate' || type === 'exclusive';

const getButtonNameById = (
  layout: CodeWindowLayout | null,
  buttonId: string,
): string | null => {
  if (!layout || !buttonId) return null;
  const matches = layout.buttons.filter((b) => b.id === buttonId);
  if (matches.length !== 1) return null;
  const [button] = matches;
  return (button.type !== 'action' && button.type !== 'label') || button.nativeOrigin ? null : button.name || null;
};

export const buildEffectiveLinks = (
  actionLinks: ActionLink[],
  customLayout: CodeWindowLayout | null,
  teamContext: TeamContext,
): EffectiveLink[] => {
  const links: EffectiveLink[] = [];

  actionLinks.forEach((link) => {
    if (!isSupportedLink(link.type)) return;
    links.push({
      from: replaceTeamPlaceholderAliases(link.from, teamContext),
      to: replaceTeamPlaceholderAliases(link.to, teamContext),
      type: link.type,
    });
  });

  if (customLayout?.buttonLinks) {
    customLayout.buttonLinks.forEach((link) => {
      const fromName = getButtonNameById(customLayout, link.fromButtonId);
      const toName = getButtonNameById(customLayout, link.toButtonId);
      if (fromName && toName && isSupportedLink(link.type)) {
        links.push({
          from: replaceTeamPlaceholderAliases(fromName, teamContext),
          to: replaceTeamPlaceholderAliases(toName, teamContext),
          type: link.type,
          fromId: link.fromButtonId,
          toId: link.toButtonId,
        });
      }
    });
  }

  return links;
};
