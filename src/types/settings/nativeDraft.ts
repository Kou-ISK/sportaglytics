// Provenance, not runtime instructions: archive-local UIDs are not shortcut or script IDs.
export type NativeRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};
export interface NativeButtonOrigin {
  ref: number;
  kind: number;
  role: 'code' | 'label' | 'unsupported';
  secondaryName?: string;
  frame?: NativeRect;
  applyLabelBeforeDeactivations?: boolean;
}
export interface NativeDraft {
  format: 'sportscode-edit-only-v1';
  links: {
    ref: number;
    from: number;
    to: number;
    kind: number;
    unresolved: boolean;
  }[];
  omittedWindowFields: string[];
  omittedButtonFields: string[];
  omittedScriptFields: string[];
  omittedLinkFields: string[];
  offsetX: number;
  offsetY: number;
  fallbackRefs: number[];
}
const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v);
const integer = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const names = (v: unknown) =>
  Array.isArray(v) &&
  v.length <= 120000 &&
  v.every((n) => typeof n === 'string');
export function isNativeButtonOrigin(v: unknown): v is NativeButtonOrigin {
  if (!object(v)) return false;
  return (
    integer(v.ref) &&
    v.ref > 0 &&
    integer(v.kind) &&
    v.role ===
      (v.kind === 0 ? 'code' : v.kind === 1 ? 'label' : 'unsupported') &&
    (v.secondaryName === undefined || typeof v.secondaryName === 'string') &&
    (v.applyLabelBeforeDeactivations === undefined ||
      typeof v.applyLabelBeforeDeactivations === 'boolean') &&
    (v.frame === undefined ||
      (object(v.frame) &&
        [v.frame.x, v.frame.y, v.frame.width, v.frame.height].every(finite)))
  );
}
export function isNativeDraft(v: unknown): v is NativeDraft {
  return (
    object(v) &&
    v.format === 'sportscode-edit-only-v1' &&
    finite(v.offsetX) &&
    finite(v.offsetY) &&
    Array.isArray(v.fallbackRefs) &&
    v.fallbackRefs.length <= 2048 &&
    v.fallbackRefs.every(integer) &&
    [
      v.omittedWindowFields,
      v.omittedButtonFields,
      v.omittedScriptFields,
      v.omittedLinkFields,
    ].every(names) &&
    Array.isArray(v.links) &&
    v.links.length <= 10240 &&
    v.links.every(
      (l) =>
        object(l) &&
        [l.ref, l.from, l.to, l.kind].every(integer) &&
        typeof l.unresolved === 'boolean',
    )
  );
}
