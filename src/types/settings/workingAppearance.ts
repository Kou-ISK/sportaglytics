import type { CodeWindowButton, CodeWindowLayout } from './coreTypes';

type Frame = Pick<CodeWindowButton, 'x' | 'y' | 'width' | 'height'>;

/** Local presentation only. Never use this as a palette, script input or role. */
export interface WorkingAppearance {
  locked?: boolean;
  stroke?: string;
  strokeWidth?: number;
  fill?: string;
  fontSize?: number;
  textAlign?: CodeWindowButton['textAlign'];
  borderRadius?: number;
  wrapText?: boolean;
  showTitle?: boolean;
  showIdentifiers?: boolean;
  /** First imported canvas coordinates, still compared against the actual document. */
  originalFrame?: Frame;
}

function within(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}
function validFrame(v: unknown): v is Frame {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const f = v as Frame;
  return (
    within(f.x, 0, 65536) &&
    within(f.y, 0, 65536) &&
    within(f.width, Number.EPSILON, 65536) &&
    within(f.height, Number.EPSILON, 65536)
  );
}
export function validWorkingAppearance(b: {
  workingAppearance?: unknown;
  type?: unknown;
  nativeOrigin?: unknown;
}): boolean {
  const a = b.workingAppearance;
  if (a === undefined) return true;
  if (!a || typeof a !== 'object' || Array.isArray(a)) return false;
  const native = b.type === 'native' && !!b.nativeOrigin;
  return Object.entries(a).every(([key, value]) => {
    if (key === 'locked') return typeof value === 'boolean';
    if (key === 'strokeWidth') return within(value, 0, 20);
    if (key === 'stroke' || (native && key === 'fill'))
      return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
    if (!native) return false;
    switch (key) {
      case 'originalFrame':
        return (
          validFrame(value) && Object.keys(value).length === 4 && validFrame(b)
        );
      case 'fontSize':
        return within(value, 8, 48);
      case 'borderRadius':
        return within(value, 0, 20);
      case 'textAlign':
        return value === 'left' || value === 'center' || value === 'right';
      case 'showTitle':
      case 'showIdentifiers':
      case 'wrapText':
        return typeof value === 'boolean';
      default:
        return false;
    }
  });
}

export function positionLocked(b: CodeWindowButton) {
  const raw = b.nativeOrigin?.frameIsLocked;
  return raw === 'unreadable' || (b.workingAppearance?.locked ?? raw === true);
}

function frame({ x, y, width, height }: Frame): Frame {
  return { x, y, width, height };
}
function equal(a: Frame, b: Frame) {
  return (
    a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
  );
}

/** Only the editor records a move. Never repair a missing baseline at load or IPC validation. */
export function recordCanvasEdit(
  before: CodeWindowLayout | null,
  next: CodeWindowLayout,
) {
  if (!before?.nativeDraft || before.id !== next.id) return next;
  const byId = new Map(before.buttons.map((b) => [b.id, b]));
  let changed = false;
  const buttons = next.buttons.map((b) => {
    const old = byId.get(b.id);
    if (
      !old?.nativeOrigin ||
      old.nativeOrigin.ref !== b.nativeOrigin?.ref ||
      equal(old, b)
    )
      return b;
    const original = old.workingAppearance?.originalFrame ?? frame(old);
    const view = { ...b.workingAppearance };
    if (equal(original, b)) delete view.originalFrame;
    else view.originalFrame = original;
    changed = true;
    return {
      ...b,
      workingAppearance: Object.keys(view).length ? view : undefined,
    };
  });
  return changed ? { ...next, buttons } : next;
}
