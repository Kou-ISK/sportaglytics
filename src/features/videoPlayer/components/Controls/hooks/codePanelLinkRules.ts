import type { EffectiveLink } from '../effectiveLinks';

interface LinkEffects {
  activateTargets: string[];
  exclusiveTargets: { name: string; buttonId?: string }[];
  deactivateTargets: string[];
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
  if (targetId && (link.fromId || link.toId)) {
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
    const counterpart =
      clickedId && (link.fromId || link.toId)
        ? link.fromId === clickedId
          ? link.to
          : link.from
        : isSameActionName(link.from, clickedName)
          ? link.to
          : link.from;

    if (link.type === 'activate' && isFromClicked) {
      pushUnique(effects.activateTargets, link.to);
      continue;
    }

    if (link.type === 'exclusive') {
      const buttonId = clickedId
        ? isFromClicked
          ? link.toId
          : link.fromId
        : undefined;
      if (
        !effects.exclusiveTargets.some(
          (target) =>
            target.name === counterpart && target.buttonId === buttonId,
        )
      )
        effects.exclusiveTargets.push({ name: counterpart, buttonId });
      continue;
    }

    if (link.type === 'deactivate' && isFromClicked) {
      pushUnique(effects.deactivateTargets, link.to);
    }
  }

  return effects;
};
