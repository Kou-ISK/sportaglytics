import type { FindTerm } from '../../../../../../types/ipc/findDraft';
import type { TimelineData } from '../../../../../../types/timeline/core';

const normalize = (value: string): string =>
  value.normalize('NFKC').toLocaleLowerCase().trim();

export const availableLabels = (timeline: TimelineData[]): FindTerm[] => {
  const labels = new Map<string, FindTerm>();
  for (const item of timeline) {
    for (const { group = '', name } of item.labels ?? []) {
      if (!name || group.length > 4096 || name.length > 4096) continue;
      labels.set(JSON.stringify([group, name]), {
        group,
        name,
        exclude: false,
      });
    }
  }
  return Array.from(labels.values()).sort(
    (a, b) => a.group.localeCompare(b.group) || a.name.localeCompare(b.name),
  );
};

/** All terms must match. Search is a view over the document, never a mutation. */
export const searchTimeline = (
  timeline: TimelineData[],
  query: string,
  clauses: FindTerm[][] = [],
): TimelineData[] => {
  const flag = normalize(query).match(/^flag:(.*)$/u)?.[1].trim();
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  return timeline
    .filter((item) => {
      if (
        clauses.length &&
        !clauses.some((clause) =>
          clause.every(
            (term) =>
              (item.labels ?? []).some(
                (label) =>
                  (label.group ?? '') === term.group &&
                  label.name === term.name,
              ) !== term.exclude,
          ),
        )
      )
        return false;
      if (flag !== undefined)
        return item.reviewFlags?.some((name) => !flag || normalize(name) === flag) ?? false;
      if (!terms.length) return true;
      const text = normalize(
        [
          item.actionName,
          item.memo,
          ...(item.reviewFlags ?? []),
          ...(item.labels ?? []).flatMap((label) => [label.group, label.name]),
        ].join(' '),
      );
      return terms.every((term) => text.includes(term));
    })
    .sort((left, right) => left.startTime - right.startTime);
};
