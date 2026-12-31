import { archivedReportControls } from './archivedReportControls';
import { chartPalette } from './countColorBindings';
import { nativeBindingScope, staticStoredTitle } from './nativeProgram';
import { parseMovieOutput } from '../../../../../shared/codeWindowScript/movieOutput';
import { nativeTally } from '../../../../../shared/codeWindowScript/recordingStats';
import { parseReportChart } from '../../../../../shared/codeWindowScript/reportChart';
import { parseCountColor, type CountSources } from '../../../../../shared/codeWindowScript/countColor';
import {
  parseReportSlice,
  type ReportSlice,
} from '../../../../../shared/codeWindowScript/reportSlice';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';
import { isNativeButtonOrigin, isRememberedFrame } from '../../../../../types/settings/nativeDraft';
import {
  parseReportMetric,
  type ReportMetric,
} from '../../../../../shared/codeWindowScript/reportMetric';
import {parseCountSelection, type CountNames } from '../../../../../shared/codeWindowScript/instanceSelection';
import {
  linesOf,
  parseInstanceCount,
  parsePassiveRowCount,
  parseReportSelection,
  parseEventReport,
  type InstanceCount,
} from '../../../../../shared/codeWindowScript/instanceCount';

/** The result of SHOW COUNT is not the title or the recording state.
 * A complete self-count cannot rename a Code or read another program.
 * Resolve this leaf set once, before resolving any dependent scripts. */
export function selfCountingCodes(
  layout: CodeWindowLayout,
  blocked: (button: CodeWindowButton) => boolean,
  direct: ReadonlyMap<string, CodeWindowButton>,
  complete: (button: CodeWindowButton) => boolean,
): ReadonlySet<string> {
  const result = new Set<string>();
  if (!layout.nativeDraft) return result;
  for (const button of layout.buttons) {
    const origin = button.nativeOrigin;
    if (
      button.type !== 'native' || !origin || origin.role !== 'code' ||
      !isNativeButtonOrigin({ ref: origin.ref, role: origin.role, kind: origin.kind }) ||
      !button.name.trim() || !button.scriptSource || blocked(button) ||
      direct.get(button.id)?.type !== 'action'
    ) continue;
    const query = parseInstanceCount(button.scriptSource) ??
      (complete(button) ? nativeTally(button.scriptSource) : undefined);
    if (query?.kind === 'self' && !query.labels && !query.times && !query.tally)
      result.add(button.id);
  }
  return result;
}

/** Only a unique, static, unlinked Code or label can supply the literal
 * name. Never substitute an ID into the script or evaluate another script. */
export function bindCountNames(
  layout: CodeWindowLayout,
  blocked: (button: CodeWindowButton) => boolean,
  selfCounts: ReadonlySet<string>,
): CountNames {
  const seen = new Set<string>();
  const aliasIds = new Set<string>();
  const allowAliases = nativeBindingScope(layout);
  const row = new Map<string, string>();
  const label = new Map<string, string>();
  for (const button of layout.buttons) {
    const id = button.scriptIdentifier;
    if (!id) continue;
    if (seen.has(id)) {
      row.delete(id);
      label.delete(id);
      continue;
    }
    seen.add(id);
    if (blocked(button) || (button.scriptSource?.trim() && !selfCounts.has(button.id))) continue;
    const origin = button.nativeOrigin;
    if (button.type === 'native') {
      if (
        !origin ||
        !isNativeButtonOrigin({
          ref: origin.ref,
          kind: origin.kind,
          role: origin.role,
        }) ||
        !button.name.trim() ||
        button.name.length > 4096
      )
        continue;
      if (allowAliases) aliasIds.add(id);
      if (origin.role === 'code') row.set(id, button.name);
      if (origin.role === 'label') label.set(id, button.name);
    } else if (!origin) {
      const value = button.type === 'action' ? button.name : button.labelValue;
      if (!value?.trim() || value.length > 4096 || value.includes('$'))
        continue;
      if (button.type === 'action') row.set(id, value);
      if (button.type === 'label') label.set(id, value);
    }
  }
  // Never bind a native variable to an additional local button.
  return layout.nativeDraft ? { row, label, aliasIds } : { row, label };
}

// BUTTON NAME is data. It may refer to a static title even if the archive
// lacks evidence for the referenced button's input role. Keep this lookup
// private to paired movie expressions, separate from recording and states.
function movieTitles(
  layout: CodeWindowLayout,
  names: CountNames,
  blocked: (button: CodeWindowButton) => boolean,
  stored?: (button: CodeWindowButton) => unknown,
) {
  const stable = staticStoredTitle(layout);
  const titles = new Map<string, string>();
  const seen = new Set<string>();
  for (const button of layout.buttons) {
    const id = button.scriptIdentifier;
    if (!id) continue;
    if (seen.has(id)) {
      titles.delete(id);
      continue;
    }
    seen.add(id);
    if (!stable(button) || blocked(button) || !literalScript(button) || !button.name.trim() ||
        button.name.length > 4096 || button.name.includes('$')) continue;
    if (layout.nativeDraft) {
      if (button.type !== 'native' || !isNativeButtonOrigin(button.nativeOrigin)) continue;
      if (!stored?.(button) && names.row.get(id) !== button.name) continue;
    } else if (button.nativeOrigin ||
        (names.row.get(id) !== button.name &&
          !(button.type === 'inactive' && !button.scriptSource?.trim()))) continue;
    titles.set(id, button.name);
  }
  return titles;
}

// Display-only outputs must consume the entire program. In particular, a
// ROW_NAME result is a string, not a playable set or a recording instruction.
function readRowOutput(source:string, id:string, names:Map<string,number>) {
  const line = source.trim();
  const name = /^SHOW[ \t]+ROW_NAME[ \t]*\([ \t]*([1-9]\d*)[ \t]*\)$/i.exec(line);
  if (name && Number.isSafeInteger(Number(name[1]))) names.set(id,Number(name[1]));
  const count = /^SHOW[ \t]+COUNT[ \t]+(.+)$/i.exec(line);
  if (!count || line.length > 16384) return;
  const query = parseCountSelection(count[1],undefined,undefined,true,true);
  if (query?.rowPosition) return query;
}

type BoundMetric = ReportMetric & { durationAction?: 'display' | 'movie' };

// Hudl Calculate Time & Length, actions 1–4. The complete metric parser
// already checks the final SHOW uses exactly the measured selection.
// Only the explicitly paired rounded LENGTH example authorizes playback.
function durationAction(metric: ReportMetric, source: string): BoundMetric['durationAction'] {
  const [measure, rounded] = metric.operations;
  if (measure.kind !== 'measure' || measure.unit !== 'seconds' || measure.statistic ||
      measure.query.kind !== 'row' || measure.query.exclude || measure.query.labels ||
      measure.query.times || metric.fixedDigits !== undefined) return;
  const lines = linesOf(source);
  if (metric.operations.length === 1) {
    if (lines.length === 1 && /^SHOW\s+LENGTH\s+INSTANCES\s+/i.test(lines[0])) return 'display';
    if (lines.length === 2 && metric.format?.kind === 'timer') return 'display';
  }
  if (metric.operations.length !== 2 || rounded.kind !== 'round' ||
      !/^SHOW\s+ROUND\s*\(/i.test(lines[1] ?? '')) return;
  if (lines.length === 2) return 'display';
  if (lines.length === 3 && /^SHOW\s+INSTANCES\s+/i.test(lines[2])) return 'movie';
}

// Pairing proves that the displayed count and the movie refer to the same
// selection. It never grants a role, a shortcut or a writing capability.
type BoundSlice = ReportSlice & { movie?: true };

function pairedSlice(slice: ReportSlice, source: string): boolean {
  // The parser demands both SHOWs for time and overlap selections. A LIMIT
  // assignment may instead be followed by just one display command.
  return slice.range.kind === 'overlap' || slice.range.kind === 'afterEvent' ||
    (slice.range.kind === 'limit' && !slice.range.measure && linesOf(source).length === 3);
}

export function reportSelections(
  layout: CodeWindowLayout,
  names: CountNames,
  blocked: (button: CodeWindowButton) => boolean,
  countColors?: CountSources,
  stored?: (button: CodeWindowButton) => unknown,
): {
  clipPreviews: ReadonlySet<string>;
  rowNames: ReadonlyMap<string,number>;
  selections: ReadonlyMap<string, InstanceCount>;
  slices: ReadonlyMap<string, BoundSlice>;
  metrics: ReadonlyMap<string, BoundMetric>;
} {
  const draft = layout.nativeDraft;
  const observed = draft && reportWindowFields(draft) ? archivedReportControls(layout) : undefined;
  const clipPreviews = new Set<string>();
  const palette=chartPalette(layout, blocked);
  const movieNames = movieTitles(layout, names, blocked, stored);
  const literalArchive = draft && isLiteralArchive(layout);
  const reportNames = layout.nativeDraft ? nativeReportNames(layout, names, !!literalArchive) : names;
  const rowNames = new Map<string,number>();
  const results = new Map<string, InstanceCount>();
  const slices = new Map<string, BoundSlice>();
  const metrics = new Map<string, BoundMetric>();
  for (const button of layout.buttons) {
    if (!button.scriptSource || blocked(button)) continue;
    const origin = button.nativeOrigin;
    // An Inactive button can contribute a complete two-pair table cell
    // without acquiring any input, recording, or cross-window authority.
    if (button.type === 'inactive' && !origin && !button.hotkey &&
        !button.copiedRecordingKey && !button.copiedShortcutEvent) {
      const events = parseEventReport(button.scriptSource) ?? readRowOutput(button.scriptSource,button.id,rowNames);
      if (events) results.set(button.id, events);
      else if (!draft && !button.workingShortcut) {
        // A local Inactive button may carry a complete report expression.
        // Its results never become state, key bindings or a movie action.
        const script=button.scriptSource;
        const count=parsePassiveRowCount(script,names);
        const slice=parseReportSlice(script,names);
        const metric=parseReportChart(script,palette,names)??parseReportMetric(script,names);
        if(count)results.set(button.id,count);
        else if(slice)slices.set(button.id,slice);
        else if(metric)metrics.set(button.id,metric);
      }
      continue;
    }
    if (button.type === 'movie' && !origin) {
      if (!draft) {
        const slice = parseReportSlice(button.scriptSource, names);
        if (slice && pairedSlice(slice, button.scriptSource)) {
          slices.set(button.id, { ...slice, movie: true });
          continue;
        }
      }
      const selection = parseReportSelection(button.scriptSource, draft ? {row:new Map(),label:new Map()} : names)
        ?? parseMovieOutput(button.scriptSource, draft ? new Map() : movieNames);
      if (selection) results.set(button.id, selection);
      continue;
    }
    const local = button.type === 'action' && !origin;
    if (
      !local &&
      (button.type !== 'native' ||
        !layout.nativeDraft ||
        !origin ||
        !isNativeButtonOrigin({
          ref: origin.ref,
          kind: origin.kind,
          role: origin.role,
        }))
    )
      continue;
    if (!local && !literalScript(button)) continue;
    if (!local && countColors && origin?.role === 'unsupported') {
      const rate = parseCountColor(button.scriptSource, countColors);
      if (rate) {
        metrics.set(button.id, rate);
        continue;
      }
    }
    if (local || (origin?.role === 'unsupported' &&
        literalArchive && countColors && reportWindowFields(draft))) {
      const chart = parseReportChart(
        button.scriptSource,
        local ? palette : countColors,
        // Never let a local addition supply a native script's ID.
        local && layout.nativeDraft ? undefined : reportNames,
      );
      if (chart) {
        metrics.set(button.id, chart);
        continue;
      }
    }
    if (button.type === 'native' && origin?.role === 'unsupported' &&
        literalArchive && !button.copiedRecordingKey && !button.copiedShortcutEvent &&
        !origin.shortcut && origin.shortcutReadStatus !== 'unreadable' && !button.hotkey &&
        !layout.nativeDraft?.omittedButtonFields.includes('m_hotkey')) {
      const events = parseEventReport(button.scriptSource) ?? readRowOutput(button.scriptSource,button.id,rowNames)
        ?? (origin.scriptRegularExpression === false ? parsePassiveRowCount(button.scriptSource, reportNames) : undefined);
      if (events) {
        results.set(button.id, events);
        continue;
      }
    }
    // Use the same filtered ID pool for the movie, duration and range.
    // Never use a dynamic or linked title as a fallback for an absent ID.
    const scope = local ? names : reportNames ?? { row: new Map(), label: new Map() };
    const extended = local || !!(literalArchive && draft && reportWindowFields(draft));
    const slice = parseReportSlice(button.scriptSource, scope, extended);
    if (slice) {
      const paired = !local && extended && observed?.(button, 0) &&
        pairedSlice(slice, button.scriptSource);
      slices.set(button.id, paired ? { ...slice, movie: true } : slice);
      continue;
    }
    const selection = !local && (
      parseReportSelection(button.scriptSource, scope, !!literalArchive)
      ?? (literalArchive && origin?.role === 'unsupported' && parseMovieOutput(button.scriptSource, movieNames))
    );
    if (selection) {
      results.set(button.id, selection);
      // Only a matching pair of SHOW COUNT and SHOW, never a standalone
      // count, a guessed switch, or an unparsed command. Reuses the very
      // same ID set as the Report, with no state or writer privileges.
      if (observed?.(button, 0) && !blocked(button) && selection.kind === 'row' &&
          !selection.rowPosition && !selection.exclude && !selection.displayOnly &&
          (!selection.tally || selection.tally.kind === 'intersection') &&
          !selection.labelRate && !selection.outputRule)
        clipPreviews.add(button.id);
    } else {
      const metric = parseReportMetric(button.scriptSource, scope, local || !!literalArchive, extended);
      if (metric) {
        const mode = !local && extended && observed?.(button, 0) && !blocked(button)
          ? durationAction(metric, button.scriptSource) : undefined;
        metrics.set(button.id, mode ? {...metric, durationAction:mode} : metric);
      }
    }
  }
  return { selections: results, metrics, slices, rowNames, clipPreviews };
}

// Older drafts lack this flag. Preserve their existing literal grammar,
// but never reinterpret explicit regex mode or a malformed declaration.
export function literalScript(button: CodeWindowButton): boolean {
  const flag = button.nativeOrigin?.scriptRegularExpression;
  return flag === undefined || flag === false;
}

export function nativeReportNames(layout: CodeWindowLayout, names: CountNames, literal: boolean): CountNames | undefined {
  if (!names.aliasIds) return;
  const ids = new Set(names.aliasIds);
  const dynamic = new Set<string>();
  const stable = staticStoredTitle(layout);
  for (const button of layout.buttons) {
    // A read-only Report may also use an archive ID when the only
    // omission is the explicitly false regex flag on every native button.
    // bindCountNames already rejected duplicate, linked and dynamic IDs.
    if (literal && button.type === 'native' && button.scriptIdentifier &&
        button.nativeOrigin?.scriptRegularExpression === false)
      ids.add(button.scriptIdentifier);
    if (button.scriptIdentifier) {
      if (!literalScript(button) || !stable(button))
        dynamic.add(button.scriptIdentifier);
    }
  }
  // A stale saved title can otherwise select another row and its footage.
  // Remove uncertain IDs after scanning so no later button can restore one.
  for (const id of dynamic) ids.delete(id);
  const allowed = (source: ReadonlyMap<string, string>) =>
    new Map([...source].filter(([id]) => ids.has(id)));
  return { row: allowed(names.row), label: allowed(names.label) };
}

// A stored presentation value is not a command. Keep its omission marker
// for the renderer and all recording paths. Only read-only Report queries can
// ignore it, and only if the raw reader actually recovered the primitive.
export function reportWindowFields(draft: NonNullable<CodeWindowLayout['nativeDraft']>) {
  return draft.omittedWindowFields.every((key) => {
    switch (key) {
      case 'm_rememberedWindowFrame': return isRememberedFrame(draft.rememberedWindowFrameRaw);
      case 'm_windowOpacity': return Number.isFinite(draft.windowOpacityRaw);
      case 'm_linkVisibilityMode': return Number.isInteger(draft.linkVisibilityModeRaw);
      case 'm_backgroundImageFillType': return Number.isInteger(draft.backgroundImageFillTypeRaw);
      case 'm_showIPadGuides': return typeof draft.showIPadGuidesRaw === 'boolean';
      default: return false;
    }
  });
}

export function isLiteralArchive(layout: CodeWindowLayout) {
  const draft = layout.nativeDraft;
  return !!draft && !draft.omittedLinkFields.length &&
    (!draft.omittedScriptFields.length ||
      (draft.omittedScriptFields.length === 1 &&
       draft.omittedScriptFields[0] === 'script_regular_expression' &&
       layout.buttons.every(b => b.type !== 'native' || b.nativeOrigin?.scriptRegularExpression === false)));
}
