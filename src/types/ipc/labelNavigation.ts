/** No row contents or writable timeline state cross this boundary. */
export interface LabelNavigation {
  session: string;
  cursor?: {
    token: string;
    total: number;
    position: number; // 1-based, 0 before the first jump
    itemId?: string;
  };
}

export type LabelRows = { session: string; rowIds: string[] };
export type LabelStep = { type: 'label-step'; token: string; direction: 1 | -1 };

const uuid = (s: unknown): s is string =>
  typeof s === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(s);

const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

export function isLabelNavigation(value: unknown): value is LabelNavigation {
  if (!record(value) || !uuid(value.session)) return false;
  const c = value.cursor;
  if (c === undefined) return true;
  return record(c) && uuid(c.token) &&
    typeof c.total === 'number' && Number.isSafeInteger(c.total) && c.total > 0 &&
    typeof c.position === 'number' && Number.isSafeInteger(c.position) &&
    c.position >= 0 && c.position <= c.total &&
    (c.position === 0 ? c.itemId === undefined : typeof c.itemId === 'string' && !!c.itemId);
}

export function isLabelRows(value: unknown): value is LabelRows {
  return record(value) && uuid(value.session) && Array.isArray(value.rowIds) &&
    value.rowIds.every(id => typeof id === 'string' && !!id) &&
    new Set(value.rowIds).size === value.rowIds.length;
}

export function isLabelStep(value: unknown): value is LabelStep {
  return record(value) && value.type === 'label-step' && uuid(value.token) &&
    (value.direction === 1 || value.direction === -1);
}
