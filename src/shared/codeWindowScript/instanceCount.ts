import { qualifiedNames } from './qualifiedNames';
import { boundLabelRow } from './labelSets';
import { binding } from './literalBinding';
export {binding} from './literalBinding';
import {
  parseCountComparison,
  parseLabelMeasure,
  type LabelMeasure,
  type CountOutputRule,
} from './labelCount';
import {
  parseCountSelection,
  parseSelection,
  type CountNames,
} from './instanceSelection';

export type TimeCondition = {
  field: 'startTime' | 'endTime' | 'duration';
  comparison: '>' | '>=' | '<' | '<=' | '=';
  seconds: number;
};

export type LabelFrequency = {
  comparison: '=' | '<' | '>=';
  times: number;
  requires?: string;
};

export type LabelCondition =
  | { left: string; operator?: undefined; frequency?: LabelFrequency }
  | { left: string; operator: 'not' }
  | { left: string; operator: 'and not'; right: string; more?: string[] }
  | { left: string; operator: 'and' | 'or'; right: string; more?: string[] };

export type GroupCondition = { name: string; absent: boolean; value?: string };

export type InstanceCount = (
  | { kind: 'all' }
  | { kind: 'self' }
  | { kind: 'row'; row: string; exclude?: true }
) & {
  rowPosition?: {
    comparison: TimeCondition['comparison'] | '!=';
    position: number;
  };
  labels?: LabelCondition;
  times?: TimeCondition[];
  group?: GroupCondition;
  tally?: LabelMeasure;
  labelRate?: true;
  /** A literal count on an inert surface, never a movie or signal. */
  displayOnly?: true;
  /** Run Timer: the final SHOW names an explicit label without the count's row filter. */
  movieLabel?: string;
  outputRule?: CountOutputRule;
};

export function linesOf(source: string): string[] {
  if (source.length > 16_384) return [];
  const lines = source.split(/\r\n?|\n/);
  if (lines.length > 128) return [];
  return lines.map((line) => line.trim()).filter(Boolean);
}

// These forms bind only a name and a selection. No expression evaluation,
// substitution into source text or execution of a partial script.
const showCount = /^SHOW[ \t]+COUNT[ \t]+(.+)$/i;
const showVariable = /^SHOW[ \t]+(\$\w+)$/i;

export function nameOperand(text: string) {
  const id =
    /^(?:#|BUTTON[ \t]+NAME[ \t]+)(?:"([^"\\\x00-\x1f]+)"|'([^'\\\x00-\x1f]+)')$/i.exec(
      text,
    );
  if (!id) return;
  const key = id[1] ?? id[2];
  if (!key.trim() || key.length > 4096) return;
  return key;
}

// BUTTON NAME example 2. Resolve a name only in its eventual role. A
// declared label may not become a row, even if both display the same text.
export function bindNames(
  lines: string[],
  result?: string,
): Map<string, string> | undefined {
  if (lines.length > 3) return;
  const ids = new Map<string, string>();
  const seen = new Set(result ? [result.toUpperCase()] : []);
  for (const line of lines) {
    const entry = binding(line);
    if (!entry || seen.has(entry.name.toUpperCase())) return;
    const key = nameOperand(entry.value);
    if (!key) return;
    ids.set(entry.name, key);
    seen.add(entry.name.toUpperCase());
  }
  return ids;
}

// One read-only query may use a saved BUTTON NAME in the row slot.
// Validate a literal slot with a constant, then bind the actual title as
// data. Never splice a document title into the expression or look up label
// IDs as Codes. A caller with multiple series must account for each alias.
export function namedRowSelection(
  expression: string,
  names: CountNames | undefined,
  aliases: ReadonlyMap<string, string>,
  used?: Set<string>,
): InstanceCount | undefined {
  const slot = /\bwhere[ \t]+row[ \t]*=[ \t]*(\$[A-Za-z]\w*)$/i.exec(expression);
  if (!slot || (!used && aliases.size !== 1)) return;
  const id = aliases.get(slot[1]);
  if (!id || !names || (names.aliasIds && !names.aliasIds.has(id))) return;
  const row = names.row.get(id);
  if (!row?.trim() || row.length > 4096 || /[\x00-\x1f]/.test(row)) return;
  const template = expression.slice(0, -slot[1].length) + '"Row"';
  const selection = qualifiedRow(template) ?? labelFrequencyQuery(template)
    ?? parseCountSelection(template, undefined, undefined, true, true);
  if (selection?.kind !== 'row' || selection.exclude || selection.row !== 'Row') return;
  used?.add(slot[1]);
  return {...selection, row};
}

// Hudl INSTANCES glossary, examples 2 and 3. A predicate over the
// labels within one scene, never a global count or event trigger.
export function labelFrequencyQuery(expression: string): InstanceCount | undefined {
  const match = /^INSTANCES[ \t]*\([ \t]*"([^"\\\x00-\x1f]{1,4096})"[ \t]*(=|<|>=)[ \t]*([1-9]\d{0,15})(?:[ \t]+AND[ \t]+"([^"\\\x00-\x1f]{1,4096})")?[ \t]*\)[ \t]+WHERE[ \t]+ROW[ \t]*=[ \t]*"([^"\\\x00-\x1f]{1,4096})"$/i.exec(expression);
  if (!match) return;
  const [, left, comparison, digits, requires, row] = match;
  if (!left.trim() || !row.trim() || (requires !== undefined && !requires.trim())) return;
  if (comparison !== '=' && comparison !== '<' && comparison !== '>=') return;
  const times = Number(digits);
  if (!Number.isSafeInteger(times)) return;
  const frequency = { comparison, times, ...(requires && { requires }) } satisfies LabelFrequency;
  return { kind: 'row', row, labels: { left, frequency } };
}

// Code & Report Events: both the named group and its value belong to
// one label. An optional phase must occur on that same row instance.
// This grammar selects instances only. It cannot identify a button role.
export function qualifiedRow(expr: string): InstanceCount | undefined {
  const pair = /^"([^"\\]+)"\s*:\s*"([^"\\]+)"(?:\s+and\s+"([^"\\]+)")?\s+where\s+row\s*=\s*"([^"\\]+)"$/i.exec(expr);
  if (!pair) return eventRow(expr);
  if (pair.slice(1).some(text => text !== undefined &&
    (!text.trim() || text.length > 1024 || /[\x00-\x1f]/.test(text)))) return;
  return {
    kind: 'row', row: pair[4],
    group: { name: pair[1], value: pair[2], absent: false },
    ...(pair[3] && { labels: { left: pair[3] } }),
  };
}

function passiveRowSelection(lines: string[]): InstanceCount | undefined {
  if (lines.length !== 1 && lines.length !== 2) return;
  const variable = lines.length === 2 ? binding(lines[0]) : undefined;
  if (lines.length === 2 && (!variable || showVariable.exec(lines[1])?.[1] !== variable.name)) return;
  const expr = variable ? /^COUNT[ \t]+(.+)$/i.exec(variable.value)?.[1] : showCount.exec(lines[0])?.[1];
  const query = expr && (labelFrequencyQuery(expr) ?? qualifiedRow(expr));
  if (query) return { ...query, displayOnly: true };
}

/** Unclassified surfaces may display these numbers only. Do not use this
 * parser to authorize a Code, movie, hotkey or cross-window output. */
export function parsePassiveRowCount(source: string, names?: CountNames): InstanceCount | undefined {
  const lines = linesOf(source);
  if (names && lines.length && lines.length <= 5) {
    const last = lines[lines.length - 1];
    const output = showVariable.exec(last)?.[1];
    const count = output && lines.length > 1 ? binding(lines[lines.length - 2]) : undefined;
    const selection = output
      ? count?.name === output && /^COUNT[ \t]+(.+)$/i.exec(count.value)?.[1]
      : showCount.exec(last)?.[1];
    const keys = bindNames(lines.slice(0, output ? -2 : -1), output);
    const qualified = keys && selection && qualifiedNames(selection, names, keys);
    if (qualified) return {...qualified, displayOnly:true};
  }
  if (names && (lines.length === 2 || lines.length === 3)) {
    const count = lines.length === 3 ? binding(lines[1]) : undefined;
    const expr = count && showVariable.exec(lines[2])?.[1] === count.name
      ? /^COUNT[ \t]+(.+)$/i.exec(count.value)?.[1]
      : lines.length === 2 && showCount.exec(lines[1])?.[1];
    const aliases = bindNames([lines[0]], count?.name);
    const result = aliases && expr && namedRowSelection(expr, names, aliases);
    if (result) return {...result, displayOnly:true};
  }
  // The LABELS IN examples count occurrences, including repeats in the
  // same scene. In contrast, a GROUP presence test counts the scene once.
  // Reuse the Code grammar only for complete literal, read-only results.
  if (lines.length === 1 || lines.length === 2) {
    const query = readCount(source,undefined,true,true);
    if (query?.displayOnly || query?.tally?.kind === 'occurrences' ||
        (query?.kind === 'all' && query.group && !query.group.absent &&
         !query.labels && !query.times && !query.rowPosition && !query.outputRule)) {
      return { ...query, displayOnly: true };
    }
  }
  const countExpression = lines.length>=2 && showCount.exec(lines[lines.length-1])?.[1];
  if (countExpression) {
    const row=boundLabelRow(lines.slice(0,-1),countExpression);
    if (row) return {...row,displayOnly:true};
  }
  const selection = passiveRowSelection(lines);
  if (selection) return selection;
  if (lines.length === 1) {
    const expression = showCount.exec(lines[0])?.[1];
    if (!expression || !/^INSTANCES[ \t]+WHERE[ \t]+ROW[ \t]*=[ \t]*(?:"[^"]+"|'[^']+')$/i.test(expression)) return;
    const query = parseCountSelection(expression);
    if (query?.kind === 'row') return { ...query, displayOnly: true };
    return;
  }
  if (lines.length !== 3 && lines.length !== 4) return;
  const output = showVariable.exec(lines.pop()!)?.[1];
  const count = binding(lines.pop()!);
  if (!count || output !== count.name) return;
  const match = /^COUNT[ \t]+(INSTANCES|\$\w+)[ \t]+WHERE[ \t]+ROW[ \t]*=[ \t]*(\$\w+)$/i.exec(count.value);
  if (!match) return;
  const label = match[1].startsWith('$') ? match[1] : undefined;
  const row = match[2];
  // A literal can look like a command. Keep it as data, never re-lex it.
  const pending = new Set(label ? [row, label] : [row]);
  if (label === row || pending.size !== lines.length) return;
  const seen = new Set([count.name.toUpperCase()]);
  const values = new Map<string, string>();
  for (const line of lines) {
    const entry = binding(line);
    if (!entry || !pending.delete(entry.name) || seen.has(entry.name.toUpperCase())) return;
    seen.add(entry.name.toUpperCase());
    const literal = /^(?:"([^"\\\x00-\x1f]+)"|'([^'\\\x00-\x1f]+)')$/.exec(entry.value);
    const value = literal?.[1] ?? literal?.[2];
    if (!value?.trim() || value.length > 4096) return;
    values.set(entry.name, value);
  }
  if (pending.size) return;
  return {
    kind: 'row', row: values.get(row)!, displayOnly: true,
    ...(label && { labels: { left: values.get(label)! } }),
  };
}

/** A complete count-only program on an eligible recording Code. */
export function parseInstanceCount(
  source: string,
  names?: CountNames,
  sets = true,
): InstanceCount | undefined {
  return readCount(source,names,sets,false);
}

function readCount(source:string, names:CountNames|undefined, sets:boolean, passive:boolean):InstanceCount|undefined {
  const lines = linesOf(source);
  if (!lines.length || lines.length > 5) return;
  const comparison = parseCountComparison(lines, sets);
  if (comparison) return comparison;
  const show = lines.pop()!;
  if (lines.length === 1) {
    const set = binding(lines[0]);
    if (
      set &&
      showCount.exec(show)?.[1] === set.name &&
      /^LABELS?(?:[ \t]|$)/i.test(set.value)
    ) {
      return parseLabelMeasure(set.value,passive);
    }
    // The OR glossary gives a selection variable followed by SHOW COUNT.
    // Don't interpret a bare string, scalar or unrelated identifier as a set.
    if (sets && set && showCount.exec(show)?.[1] === set.name) {
      const query = parseCountSelection(set.value);
      if (query && query.kind !== 'self' &&
          (query.labels?.operator || query.group || (query.labels && query.kind === 'row')))
        return query;
    }
  }
  const result = showVariable.exec(show)?.[1];
  let expression = showCount.exec(show)?.[1];
  if (result && lines.length) {
    const variable = binding(lines.pop()!);
    if (!variable || result !== variable.name) return;
    expression = /^COUNT[ \t]+(.+)$/i.exec(variable.value)?.[1];
  }
  if (!expression) return;
  if (!lines.length) {
    // Hudl Range example 1 is specifically a strict start-time lower
    // bound. Keep the spelling out of writer and action grammars.
    const lower = passive && /^INSTANCES[ \t]+WHERE[ \t]+RANGE[ \t]*>[ \t]*(\d+(?:\.\d+)?)$/i.exec(expression);
    if (lower && Number.isFinite(Number(lower[1]))) return {
      kind:'all', times:[{field:'startTime',comparison:'>',seconds:Number(lower[1])}],
      displayOnly:true,
    };
    const measure = parseLabelMeasure(expression,passive);
    if (measure) return measure;
  }
  const aliases = bindNames(lines, result);
  if (aliases) return parseCountSelection(expression, names, aliases, sets);
}

/** A matched count + clip selection for the read-only Report. Do not
 * authorize a button, key or a movie action based on this script. */
export function parseReportSelection(
  source: string,
  names: CountNames,
  sets = true,
): InstanceCount | undefined {
  const lines = linesOf(source);
  if (lines.length < 2 || lines.length > 6) return;
  const count = showCount.exec(lines[lines.length - 2])?.[1];
  if (!count) return;
  const last = lines[lines.length - 1];
  if (lines.length === 2) {
    // Keep the original ID-aware row form. Additional literal forms must
    // repeat the complete selection, including exclusions, in SHOW.
    if (/^SHOW[ \t]+(.+)$/i.exec(last)?.[1] !== count) return;
    if (/^INSTANCES[ \t]+WHERE[ \t]/i.test(count)) {
      const existing = parseSelection(count, names);
      if (existing?.kind === 'row') return existing;
    }
    if (!sets) return;
    const literal = labelFrequencyQuery(count) ?? qualifiedRow(count) ?? qualifiedNames(count, names, new Map());
    if (literal) return literal;
    const filter = parseCountSelection(count, undefined, undefined, true, true);
    if (filter && filter.kind !== 'self' && (filter.rowPosition || filter.group ||
        (filter.kind === 'row' && filter.labels && filter.labels.operator !== 'not')))
      return filter;
    return;
  }
  const selection = binding(lines[lines.length - 3]);
  if (
    !selection ||
    count !== selection.name ||
    showVariable.exec(last)?.[1] !== selection.name
  )
    return;
  const aliases = bindNames(lines.slice(0, -3), selection.name);
  if (!aliases) return;
  if (sets) {
    const cell = qualifiedNames(selection.value, names, aliases);
    if (cell) return cell;
  }
  if (sets && aliases.size === 1) {
    const named = namedRowSelection(selection.value, names, aliases);
    if (named) return named;
  }
  const result =
    parseSelection(selection.value, names, aliases) ??
    (sets && !aliases.size
      ? labelFrequencyQuery(selection.value) ?? qualifiedRow(selection.value) ??
        parseCountSelection(selection.value, undefined, undefined, true, true)
      : undefined);
  // A Report can select across the front timeline. Never substitute the
  // output button's display name for an implicit Code row.
  if (result?.kind === 'row' && !result.group) return result;
  if (
    sets &&
    result &&
    result.kind !== 'self' &&
    !aliases.size &&
    (result.labels?.operator ||
      result.group ||
      result.times ||
      result.rowPosition)
  )
    return result;
}

// Code & Report Events. The two group/value pairs must occur together
// in one instance of the specified row. Keep the report read-only.
export function parseEventReport(source: string): InstanceCount | undefined {
  const lines = linesOf(source);
  if (lines.length !== 2) return;
  const variable = binding(lines[0]);
  if (!variable || showVariable.exec(lines[1])?.[1] !== variable.name) return;
  const expression = /^count[ \t]+(.+)$/i.exec(variable.value)?.[1];
  return expression ? eventRow(expression) : undefined;
}

function eventRow(expression: string): InstanceCount | undefined {
  const match =
    /^"([^"\\]+)"\s*:\s*"([^"\\]+)"\s+and\s+"([^"\\]+)"\s*:\s*"([^"\\]+)"\s+where\s+row\s*=\s*"([^"\\]+)"$/i.exec(
      expression,
    );
  if (
    !match ||
    match[1] === match[3] ||
    match
      .slice(1)
      .some((t) => !t.trim() || t.length > 1024 || /[\x00-\x1f]/.test(t))
  )
    return;
  return {
    kind: 'row',
    row: match[5],
    tally: {
      kind: 'intersection',
      pairs: [
        { group: match[1], name: match[2] },
        { group: match[3], name: match[4] },
      ],
    },
  };
}
