import type { EffectiveLink } from '../effectiveLinks';

type StopTarget = { name: string; buttonId?: string };

interface LinkEffects {
  activateTargets: string[];
  exclusiveTargets: StopTarget[];
  deactivateTargets: StopTarget[];
}

const pushUnique = (items: string[], value: string): void => {
  if (!items.includes(value)) {
    items.push(value);
  }
};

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
    const isFromClicked =
      clickedId && (link.fromId || link.toId)
        ? link.fromId === clickedId
        : isSameActionName(link.from, clickedName);
    if (link.type === 'activate' && isFromClicked) {
      pushUnique(effects.activateTargets, link.to);
      continue;
    }

    if (
      link.type !== 'exclusive' &&
      !(link.type === 'deactivate' && isFromClicked)
    )
      continue;
    const targets =
      link.type === 'exclusive'
        ? effects.exclusiveTargets
        : effects.deactivateTargets;
    const name = isFromClicked ? link.to : link.from;
    const buttonId = clickedId
      ? isFromClicked
        ? link.toId
        : link.fromId
      : undefined;
    if (
      !targets.some(
        (target) => target.name === name && target.buttonId === buttonId,
      )
    ) {
      targets.push({ name, buttonId });
    }
  }

  return effects;
};
