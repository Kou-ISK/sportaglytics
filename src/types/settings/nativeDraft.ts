import { validChartRecord, type ObservedChart } from './observedChart';
import { nativeFlagKeys, type NativeFlags, isNativeArchiveProfile, type NativeArchiveProfile } from './nativeArchiveProfile';
import { isNativeShortcut, type NativeShortcut } from './nativeShortcut';
import {
  isNativeButtonAppearance,
  isNativeCanvasAppearance,
} from './nativeAppearance';
import type {
  NativeButtonAppearance,
  NativeCanvasAppearance,
} from './nativeAppearance';

// Provenance, not runtime instructions: archive-local UIDs are not shortcut or script IDs.
export type NativeRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};
// Observed source fields only. Disabled values may be nonzero; never execute
// raw fields directly or fill missing fields with a recording default.
export interface NativeButtonTiming {
  customLeadEnabled?: boolean;
  customLeadSeconds?: number;
  lagEnabled?: boolean;
  lagSeconds?: number;
  lagReactive?: boolean;
}
export interface NativeButtonOrigin extends NativeFlags {
  ref: number;
  kind: number;
  /** Direct archive integer only. Never selects a button role or a command. */
  actionTypeRaw?: number | 'unreadable';
  chartRaw?: ObservedChart | 'unreadable';
  /** Direct scalar only. No external name lists or URLs are resolved. */
  autoloadRenamesRaw?: boolean | 'unreadable';
  role: 'code' | 'label' | 'unsupported';
  secondaryName?: string;
  frame?: NativeRect;
  applyLabelBeforeDeactivations?: boolean;
  shortcut?: NativeShortcut;
  /** On archives with unreadable hotkeys, distinguish affected buttons from known unassigned ones. */
  shortcutReadStatus?: 'unassigned' | 'unreadable';
  /** Direct plist boolean only. Missing in legacy drafts. Never a request to evaluate a pattern. */
  scriptRegularExpression?: boolean | 'unreadable';
  sourceTiming?: NativeButtonTiming;
  appearance?: NativeButtonAppearance;
}
export interface NativeDraft {
  format: 'sportscode-edit-only-v1';
  archiveProfile?: NativeArchiveProfile;
  appearance?: NativeCanvasAppearance;
  links: {
    ref: number;
    from: number;
    to: number;
    kind: number;
    unresolved: boolean;
  }[];
  /** Direct m_defaultLeadTime in seconds. Absence does not mean zero. */
  defaultLeadSeconds?: number;
  /** Inner $top only. No inferred defaults or numeric booleans. */
  mergeInstancesDuringCoding?: boolean;
  isReadOnly?: boolean | 'unreadable';
  /** Unscaled observation. Never used as a CSS or OS opacity. */
  windowOpacityRaw?: number;
  linkVisibilityModeRaw?: number;
  backgroundImageFillTypeRaw?: number;
  showIPadGuidesRaw?: boolean;
  /** Observation only. Does not control placement or grant recording. */
  rememberedWindowFrameRaw?: NativeRect;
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
const isNativeButtonTiming = (v: unknown): v is NativeButtonTiming =>
  object(v) &&
  [v.customLeadEnabled, v.lagEnabled, v.lagReactive].every(
    (value) => value === undefined || typeof value === 'boolean',
  ) &&
  [v.customLeadSeconds, v.lagSeconds].every(
    (value) => value === undefined || finite(value),
  );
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
    (v.shortcut === undefined || isNativeShortcut(v.shortcut)) &&
    (v.shortcutReadStatus === undefined ||
      (v.shortcut === undefined &&
        (v.shortcutReadStatus === 'unassigned' || v.shortcutReadStatus === 'unreadable'))) &&
    (v.autoloadRenamesRaw === undefined || v.autoloadRenamesRaw === 'unreadable' ||
      typeof v.autoloadRenamesRaw === 'boolean') &&
    (v.chartRaw === undefined || v.chartRaw === 'unreadable' || validChartRecord(v.chartRaw)) &&
    (v.actionTypeRaw === undefined || v.actionTypeRaw === 'unreadable' ||
      (typeof v.actionTypeRaw === 'number' && Number.isSafeInteger(v.actionTypeRaw) && v.actionTypeRaw >= 0)) &&
    (v.scriptRegularExpression === undefined ||
      typeof v.scriptRegularExpression === 'boolean' ||
      v.scriptRegularExpression === 'unreadable') &&
    nativeFlagKeys.every(key=>v[key]===undefined || typeof v[key]==='boolean' || v[key]==='unreadable') &&
    (v.sourceTiming === undefined || isNativeButtonTiming(v.sourceTiming)) &&
    (v.appearance === undefined || isNativeButtonAppearance(v.appearance)) &&
    (v.frame === undefined ||
      (object(v.frame) &&
        [v.frame.x, v.frame.y, v.frame.width, v.frame.height].every(finite)))
  );
}
export function isRememberedFrame(v: unknown): v is NativeRect {
  return object(v) && finite(v.x) && finite(v.y) &&
    finite(v.width) && v.width >= 0 && finite(v.height) && v.height >= 0;
}
export function isNativeDraft(v: unknown): v is NativeDraft {
  return (
    object(v) &&
    v.format === 'sportscode-edit-only-v1' &&
    (v.archiveProfile === undefined || isNativeArchiveProfile(v.archiveProfile)) &&
    (v.appearance === undefined || isNativeCanvasAppearance(v.appearance)) &&
    (v.defaultLeadSeconds === undefined ||
      (finite(v.defaultLeadSeconds) && v.defaultLeadSeconds >= 0)) &&
    (v.mergeInstancesDuringCoding === undefined || typeof v.mergeInstancesDuringCoding === 'boolean') &&
    (v.isReadOnly === undefined || typeof v.isReadOnly === 'boolean' || v.isReadOnly === 'unreadable') &&
    (v.windowOpacityRaw === undefined || finite(v.windowOpacityRaw)) &&
    (v.linkVisibilityModeRaw === undefined || integer(v.linkVisibilityModeRaw)) &&
    (v.backgroundImageFillTypeRaw === undefined || integer(v.backgroundImageFillTypeRaw)) &&
    (v.showIPadGuidesRaw === undefined || typeof v.showIPadGuidesRaw === 'boolean') &&
    (v.rememberedWindowFrameRaw === undefined || isRememberedFrame(v.rememberedWindowFrameRaw)) &&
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
