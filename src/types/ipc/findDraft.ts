export interface FindTerm {
  group: string;
  name: string;
  exclude: boolean;
}

/** OR across clauses, AND within each clause. No IDs or result snapshots. */
export interface FindDraft {
  query: string;
  clauses: FindTerm[][];
}

export const MAX_FIND_TERMS = 32;
export const MAX_FIND_QUERY = 16384;

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

export function isFindDraft(value: unknown): value is FindDraft {
  if (
    !record(value) ||
    Object.keys(value).length !== 2 ||
    typeof value.query !== 'string' ||
    value.query.length > MAX_FIND_QUERY ||
    !Array.isArray(value.clauses) ||
    value.clauses.length > MAX_FIND_TERMS
  )
    return false;
  let count = 0;
  for (const clause of value.clauses) {
    if (!Array.isArray(clause) || !clause.length) return false;
    count += clause.length;
    if (count > MAX_FIND_TERMS) return false;
    for (const term of clause) {
      if (
        !record(term) ||
        Object.keys(term).length !== 3 ||
        typeof term.group !== 'string' ||
        term.group.length > 4096 ||
        typeof term.name !== 'string' ||
        !term.name ||
        term.name.length > 4096 ||
        typeof term.exclude !== 'boolean'
      )
        return false;
    }
  }
  return true;
}
