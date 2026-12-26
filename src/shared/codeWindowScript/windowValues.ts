import {
  parseOutputPath,
  type OutputWindow,
  type ReadField,
} from './outputPath';

// Transport only requested, evaluated scalar values. No paths, executable
// commands, recording IDs, notes or scripts from the second writer.
export type WindowValues = {
  name: string;
  entries: { field: ReadField; key: string; value: string | number | null }[];
};

export type WindowReferences = WindowValues & { additional?: WindowValues[] };

export function validReferences(
  input: unknown,
  maximum: number,
): input is WindowReferences {
  if (!isWindowValues(input)) return false;
  if (!('additional' in input) || input.additional === undefined) return true;
  const rest = input.additional;
  if (!Array.isArray(rest) || rest.length >= maximum) return false;
  const names = new Set([input.name]);
  for (const value of rest) {
    if (
      !isWindowValues(value) ||
      'additional' in value ||
      names.has(value.name)
    )
      return false;
    names.add(value.name);
  }
  return true;
}

const fields = new Set([
  'name',
  'identifier',
  'state',
  'output',
  'named-output',
]);
const valid = (s: unknown): s is string =>
  typeof s === 'string' &&
  !!s.trim() &&
  s.length <= 4096 &&
  !/[\\\x00-\x1f]/.test(s);
const identity = (field: ReadField, key: string) =>
  JSON.stringify([field, key]);
const limit = 512;

export function isWindowValues(input: unknown): input is WindowValues {
  if (!input || typeof input !== 'object') return false;
  const { name, entries } = input as WindowValues;
  if (!valid(name) || !Array.isArray(entries) || entries.length > limit)
    return false;
  const seen = new Set<string>();
  for (const item of entries) {
    if (!item || !fields.has(item.field) || !valid(item.key)) return false;
    const { field, key, value } = item;
    const id = identity(field, key);
    if (seen.has(id)) return false;
    seen.add(id);
    if (field === 'state') {
      if (value !== '0' && value !== '1') return false;
    } else if (field === 'identifier' || field === 'name') {
      if (!valid(value)) return false;
    } else if (
      value !== null &&
      !valid(value) &&
      (!Number.isSafeInteger(value) || value < 0)
    )
      return false;
  }
  return true;
}

export function readWindowValues(values: WindowValues): OutputWindow {
  const data = new Map(
    values.entries.map((e) => [identity(e.field, e.key), e.value]),
  );
  return {
    name: values.name,
    read(field, key) {
      const v = data.get(identity(field, key));
      if (typeof v !== 'number') return v;
    },
    count(field, key) {
      const v = data.get(identity(field, key));
      if (typeof v === 'number') return v;
    },
  };
}

type ReaderButton = {
  scriptSource?: string;
  type?: string;
  nativeOrigin?: unknown;
};

export function requestedValues(
  reader: readonly ReaderButton[],
  source: OutputWindow,
): WindowValues | undefined {
  const entries: WindowValues['entries'] = [];
  const requested = new Set<string>();
  function include(window: string | undefined, field: ReadField, key: string) {
    if (window !== source.name || requested.size > limit) return;
    const id = identity(field, key);
    if (requested.has(id)) return;
    requested.add(id);
    const count =
      field === 'output' || field === 'named-output'
        ? source.count?.(field, key)
        : undefined;
    const value = count ?? source.read(field, key);
    if (value !== undefined) entries.push({ field, key, value });
  }
  visitWindowReads(reader, include);
  if (requested.size > limit) return;
  const values = { name: source.name, entries };
  if (requested.size && isWindowValues(values)) return values;
}

function visitWindowReads(
  reader: readonly ReaderButton[],
  include: (window: string | undefined, field: ReadField, key: string) => void,
) {
  for (const button of reader) {
    if (!button.scriptSource) continue;
    for (const line of parseOutputPath(
      button.scriptSource,
      true,
      (button.type === 'label' && !button.nativeOrigin) || button.type === 'native',
    ) ?? []) {
      for (const term of line.condition?.terms ?? [])
        include(term.window, 'state', term.key);
      for (const atom of [...line.atoms, ...(line.alternative ?? [])]) {
        if (atom.type === 'reference')
          include(atom.window, atom.field, atom.key);
      }
    }
  }
}

export function requestedWindows(reader: readonly ReaderButton[]) {
  const names = new Set<string>();
  visitWindowReads(reader, (name) => {
    if (name) names.add(name);
  });
  return names;
}
