import { archivedReportControls } from './archivedReportControls';
import {
  literalScript,
  isLiteralArchive,
  nativeReportNames,
  reportWindowFields,
} from './countBindings';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { isNativeButtonOrigin } from '../../../../../types/settings/nativeDraft';
import { stateIndex } from '../../../../../shared/codeWindowScript/stateReferences';
import type { CountNames } from '../../../../../shared/codeWindowScript/instanceSelection';
import {
  parseReportFilter,
  type ReportFilter,
} from '../../../../../shared/codeWindowScript/reportFilter';
import { toggleEdges } from '../../../../../shared/codeWindowScript/toggleEdges';
import type { TimelineData } from '../../../../../types/timeline/core';
import { matchesCount, type CountResult } from './instanceCounts';

export function bindReportFilters(
  layout: CodeWindowLayout,
  names: CountNames,
  blocked: (button: CodeWindowLayout['buttons'][number]) => boolean,
  witnessed?: ReadonlyMap<string, string>,
): ReadonlyMap<string, ReportFilter> {
  const result = new Map<string, ReportFilter>();
  const draft = layout.nativeDraft;
  const observed = draft && (draft.omittedButtonFields.length || witnessed?.size) ? archivedReportControls(layout) : undefined;
  if (
    draft &&
    (draft.omittedLinkFields.length ||
      !isLiteralArchive(layout) ||
      !reportWindowFields(draft) ||
      (draft.omittedButtonFields.length && !observed))
  )
    return result;
  // Use the same immutable ID scope as the paired movie query and Chart.
  // The extra IDs never flow back into recording scripts or key dispatch.
  const scope = draft ? nativeReportNames(layout, names, true) : names;
  if (!scope) return result;
  const index = stateIndex(layout.buttons).id;
  const peers = toggleEdges(layout);
  for (const button of layout.buttons) {
    if (
      !button.scriptSource ||
      !/show\s+count/i.test(button.scriptSource) ||
      (observed && !observed(button, 0)) ||
      blocked(button)
    )
      continue;
    // Report controls are temporary. Reading a literal title from the
    // archive never grants its button a Toggle, key or Make Movie role.
    if (
      draft
        ? button.type !== 'native' ||
          !isNativeButtonOrigin(button.nativeOrigin) ||
          button.nativeOrigin.role !== 'unsupported' ||
          !literalScript(button)
        : button.type !== 'action' || button.nativeOrigin
    )
      continue;
    const choices: string[] = [];
    const filter = parseReportFilter(
      button.scriptSource,
      (id) => scope.row.get(id),
      (id) => {
        const b = index.get(id);
        if (!b) return;
        const observer = draft && observed && witnessed?.has(b.id);
        if (b.scriptSource?.trim() && !observer && !peers.has(b.id)) return;
        if (draft) {
          if (
            (observed && (!observed(b, 1) || (!!b.scriptSource && !observer))) ||
            blocked(b) ||
            b.type !== 'native' ||
            !isNativeButtonOrigin(b.nativeOrigin) ||
            b.nativeOrigin.role !== 'unsupported' ||
            !literalScript(b)
          )
            return;
        } else {
          const edges = peers.get(b.id);
          if (!edges || choices.some((other) => !edges.has(other))) return;
          choices.push(b.id);
        }
        return b.name;
      },
    );
    if (filter) result.set(button.id, filter);
  }
  return result;
}

export function filterEvidence(
  buttonId: string,
  filter: ReportFilter,
  id: string,
  timeline: readonly TimelineData[],
): { row: CountResult; movie: CountResult; occurrences: number } | undefined {
  const label = filter.choices.find((choice) => choice.id === id)?.label;
  if (!label) return;
  const movie: CountResult = {
    buttonId,
    name: label,
    labels: { left: label },
    count: 0,
  };
  const row = { ...movie, row: filter.row };
  let occurrences = 0;
  for (const scene of timeline) {
    if (!matchesCount(scene, movie)) continue;
    movie.count++;
    if (scene.actionName !== row.row) continue;
    row.count++;
    occurrences += scene.labels?.filter((l) => l.name === label).length ?? 0;
  }
  return { row, movie, occurrences };
}
