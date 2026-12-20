import {
  parseCountSelection,
  parseSelection,
  type CountNames,
} from './instanceSelection';

export type TimeCondition = {
  field: 'startTime' | 'endTime';
  comparison: '>' | '>=' | '<' | '<=' | '=';
  seconds: number;
};

export type LabelCondition =
  | { left: string; operator?: undefined }
  | { left: string; operator: 'and' | 'or' | 'and not'; right: string };

export type GroupCondition = { name: string; absent: boolean };

export type InstanceCount = (
  | { kind: 'all' }
  | { kind: 'self' }
  | { kind: 'row'; row: string; exclude?: true }
) & {
  labels?: LabelCondition;
  times?: TimeCondition[];
  group?: GroupCondition;
};

export function linesOf(source: string): string[] {
  if (source.length > 16_384) return [];
  const lines = source.split(/\r\n?|\n/);
  if (lines.length > 128) return [];
  return lines.map((line) => line.trim()).filter(Boolean);
}

// These forms bind only a name and a selection. No expression evaluation,
// substitution into source text or execution of a partial script.
const assignment = /^(\$[A-Za-z][A-Za-z0-9_]*)[ \t]*=[ \t]*(.+)$/;
const showCount = /^SHOW[ \t]+COUNT[ \t]+(.+)$/i;
const showVariable = /^SHOW[ \t]+(\$\w+)$/i;

export function binding(
  line: string,
): { name: string; value: string } | undefined {
  const match = assignment.exec(line);
  if (match && match[1].toUpperCase() !== '$THIS_BUTTON')
    return { name: match[1], value: match[2] };
}

/** A complete count-only program on an eligible recording Code. */
export function parseInstanceCount(
  source: string,
  names?: CountNames,
): InstanceCount | undefined {
  const lines = linesOf(source);
  if (lines.length === 1) {
    const expression = showCount.exec(lines[0])?.[1];
    if (expression) return parseCountSelection(expression, names);
  }
  if (lines.length !== 2) return;
  const variable = binding(lines[0]);
  if (!variable || showVariable.exec(lines[1])?.[1] !== variable.name) return;
  const expression = /^COUNT[ \t]+(.+)$/i.exec(variable.value)?.[1];
  if (expression) return parseCountSelection(expression, names);
}

/** A matched count + clip selection for the read-only Report. Do not
 * authorize a button, key or a movie action based on this script. */
export function parseReportSelection(
  source: string,
  names: CountNames,
): InstanceCount | undefined {
  const lines = linesOf(source);
  if (lines.length < 2 || lines.length > 4) return;
  const count = showCount.exec(lines[lines.length - 2])?.[1];
  if (!count) return;
  const last = lines[lines.length - 1];
  if (lines.length === 2) {
    // The paired literal-row example displays precisely the same set.
    if (
      !/^INSTANCES[ \t]+WHERE[ \t]/i.test(count) ||
      /^SHOW[ \t]+(.+)$/i.exec(last)?.[1] !== count
    )
      return;
    const result = parseSelection(count, names);
    return result?.kind === 'row' ? result : undefined;
  }
  const selection = binding(lines[lines.length - 3]);
  if (
    !selection ||
    count !== selection.name ||
    showVariable.exec(last)?.[1] !== selection.name
  )
    return;
  let alias;
  if (lines.length === 4) {
    const first = binding(lines[0]);
    if (!first || first.name.toLowerCase() === selection.name.toLowerCase())
      return;
    const id = /^#(?:"([A-Za-z0-9_]+)"|'([A-Za-z0-9_]+)')$/.exec(first.value);
    if (!id) return;
    const row = names.row.get(id[1] ?? id[2]);
    if (!row) return;
    alias = { name: first.name, row };
  }
  const result = parseSelection(selection.value, names, alias);
  // An action's name is not a Code name. Require an explicit scope.
  if (result?.kind === 'row') return result;
}
