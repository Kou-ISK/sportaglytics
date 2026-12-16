import type { EffectiveLink } from '../effectiveLinks';

type LinkTarget = { name: string; buttonId?: string };

interface LinkEffects {
  activateTargets: LinkTarget[];
  exclusiveTargets: LinkTarget[];
  deactivateTargets: LinkTarget[];
}

const isLinkRelatedToTarget = (
  link: EffectiveLink,
  targetName: string,
  isSameActionName: (a: string, b: string) => boolean,
  targetId?: string,
): boolean => {
  if (link.fromId || link.toId) {
    if (!targetId || !link.fromId || !link.toId) return false;
    return link.fromId === targetId || link.toId === targetId;
  }
  return (
    isSameActionName(link.from, targetName) ||
    isSameActionName(link.to, targetName)
  );
};

export const findRelatedLinks = (
  links: EffectiveLink[],
  targetName: string,
  isSameActionName: (a: string, b: string) => boolean,
  targetId?: string,
): EffectiveLink[] => {
  return links.filter((link) =>
    isLinkRelatedToTarget(link, targetName, isSameActionName, targetId),
  );
};

export const resolveLinkEffects = (
  relatedLinks: EffectiveLink[],
  clickedName: string,
  isSameActionName: (a: string, b: string) => boolean,
  clickedId?: string,
): LinkEffects => {
  const effects: LinkEffects = {
    activateTargets: [],
    exclusiveTargets: [],
    deactivateTargets: [],
  };

  for (const link of relatedLinks) {
    if (!isLinkRelatedToTarget(link, clickedName, isSameActionName, clickedId))
      continue;
    const isFromClicked =
      clickedId && (link.fromId || link.toId)
        ? link.fromId === clickedId
        : isSameActionName(link.from, clickedName);
    if (link.type !== 'activate' && link.type !== 'deactivate' && link.type !== 'exclusive')
      continue;
    if (!isFromClicked && link.type !== 'exclusive') continue;
    const targets =
      link.type === 'exclusive'
        ? effects.exclusiveTargets
        : link.type === 'activate'
          ? effects.activateTargets
          : effects.deactivateTargets;
    const name = isFromClicked ? link.to : link.from;
    const buttonId = clickedId
      ? isFromClicked
        ? link.toId
        : link.fromId
      : undefined;
    if (
      !targets.some(
        (target) =>
          target.buttonId === buttonId && (buttonId !== undefined || target.name === name),
      )
    ) {
      targets.push({ name, buttonId });
    }
  }

  return effects;
};
