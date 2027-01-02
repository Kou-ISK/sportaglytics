import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import type { ReportFilter } from '../../../../../shared/codeWindowScript/reportFilter';
import { archivedReportControls } from './archivedReportControls';
import { filterEvidence } from './reportFilters';
import type { TimelineData } from '../../../../../types/timeline/core';

// Only complete Filter Labels programs supply evidence of a switch and
// the corresponding SHOW action. A slot number alone is never sufficient.
// Read only the filter's own snapshot; never issue a state change to a Code.
export function archiveActions(
  layout: CodeWindowLayout,
  filters: ReadonlyMap<string, ReportFilter>,
  active: ReadonlySet<string>,
  witnessed?: ReadonlyMap<string, string>,
  exclusive?: ReadonlySet<string>,
) {
  if (!filters.size || !layout.nativeDraft || (layout.nativeDraft.links.length && !exclusive) ||
      layout.buttonLinks?.length) return;
  const accepts = archivedReportControls(layout);
  if (!accepts) return;
  const buttons = new Map(layout.buttons.map(b => [b.id, b]));
  if (buttons.size !== layout.buttons.length) return;
  const switches = new Set<string>();
  const movies = new Map<string, {filter: ReportFilter; choice: string; title: string}>();
  for (const [id, filter] of filters) {
    const output = buttons.get(id);
    if (!output || !accepts(output, 0)) continue;
    const members = filter.choices.map(choice =>
      layout.buttons.find(b => b.scriptIdentifier === choice.id));
    if (members.some(b => !b || (exclusive && !witnessed?.has(b.id)) || (b.scriptSource && !witnessed?.has(b.id)) || !accepts(b, 1))) continue;
    const selected = members.filter(b => b && active.has(b.id));
    for (const b of members) if (b) switches.add(b.id);
    const choice = selected.length === 1 ? selected[0] : undefined;
    // No implicit exclusivity: more than one true assignment requires an
    // order we cannot infer. Require one selected value for presentation.
    if (choice?.scriptIdentifier) movies.set(id, {
      choice: choice.scriptIdentifier, filter, title: choice.name,
    });
  }
  return {switches, movies};
}

export function filterPreview(
  plan: ReturnType<typeof archiveActions>,
  id: string,
  timeline: readonly TimelineData[],
) {
  const entry = plan?.movies.get(id);
  return entry && filterEvidence(id, entry.filter, entry.choice, timeline);
}
