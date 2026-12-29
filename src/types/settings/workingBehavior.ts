import type { CodeWindowButton } from './coreTypes';
import { isNativeButtonOrigin } from './nativeDraft';

export type CodeGuards = {
  labels: 'allow' | 'last' | 'blocked';
  protect: boolean;
  populate: boolean;
};
export const defaultGuards: CodeGuards = {
  labels: 'allow',
  protect: false,
  populate: false,
};
export type CodeBehavior = CodeGuards & {
  lead: number;
  // null is a two-press code. Never interpret an invalid Lag as manual.
  lag: number | null;
  extend: boolean;
};
export type WorkingBehavior = CodeGuards | CodeBehavior | { before: boolean };

export function validDuration(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 600
  );
}
export function validWorkingBehavior(button: Record<string, unknown>): boolean {
  const b = button.workingBehavior;
  if (b === undefined) return true;
  if (!b || typeof b !== 'object' || Array.isArray(b)) return false;
  const size = Object.keys(b).length;
  const origin = button.nativeOrigin;
  const native = button.type === 'native' && isNativeButtonOrigin(origin);
  if ('before' in b)
    return (
      size === 1 &&
      typeof b.before === 'boolean' &&
      native &&
      origin.role === 'label' &&
      typeof origin.applyLabelBeforeDeactivations === 'boolean'
    );
  if (
    !(
      'protect' in b &&
      typeof b.protect === 'boolean' &&
      'populate' in b &&
      typeof b.populate === 'boolean' &&
      'labels' in b &&
      (b.labels === 'allow' || b.labels === 'blocked' || b.labels === 'last')
    )
  )
    return false;
  if (button.type === 'action') return origin === undefined && size === 3;
  return (
    native &&
    origin.role === 'code' &&
    size === 6 &&
    'lead' in b &&
    validDuration(b.lead) &&
    'extend' in b &&
    typeof b.extend === 'boolean' &&
    'lag' in b &&
    (b.lag === null ? !b.extend : validDuration(b.lag) && b.lag > 0)
  );
}
export function localGuards(button?: CodeWindowButton): CodeGuards | undefined {
  const b = button?.workingBehavior;
  return button?.type === 'action' &&
    !button.nativeOrigin &&
    b &&
    'labels' in b &&
    validWorkingBehavior({ ...button })
    ? b
    : undefined;
}
