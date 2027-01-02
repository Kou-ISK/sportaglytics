import { nativeFlagsOf } from '../../../src/types/settings/nativeArchiveProfile';
import { createHash } from 'node:crypto';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../src/types/settings/coreTypes';
import type { NativeRect } from '../../../src/types/settings/nativeDraft';
import { decodeAuthoringSnapshot } from './authoringSnapshot';

// Preserve raw frames in origin; make negative origins reachable by scrolling.
// Missing, zero or unusually large rectangles belong on an explicit fallback
// shelf, never silently convert a dimension into a plausible native measurement.
const usable = (r: NativeRect | undefined): r is NativeRect =>
  !!r &&
  r.width > 0 &&
  r.height > 0 &&
  Math.max(Math.abs(r.x), Math.abs(r.y), r.width, r.height) <= 16384;
export function makeNativeDraft(
  bytes: Buffer,
  name: string,
): { version: 4; layout: CodeWindowLayout } {
  const s = decodeAuthoringSnapshot(bytes);
  const id = 'native-' + createHash('sha256').update(bytes).digest('hex');
  const frames = s.buttons.map((b) => b.frame).filter(usable);
  const offsetX = -Math.min(0, ...frames.map((r) => r.x)) || 0,
    offsetY = -Math.min(0, ...frames.map((r) => r.y)) || 0;
  const bottom = Math.max(0, ...frames.map((r) => r.y + offsetY + r.height));
  const hasUnreadableShortcut =
    s.diagnostics.omittedButtonFields.includes('m_hotkey');
  const fallbackRefs: number[] = [];
  const buttons = s.buttons.map((b): CodeWindowButton => {
    const {
      ref,
      kind,
      role,
      secondaryName,
      applyLabelBeforeDeactivations,
      sourceTiming,
      appearance,
      frame,
    } = b;
    const index = fallbackRefs.length;
    if (!usable(frame)) fallbackRefs.push(ref);
    const drawn = usable(frame)
      ? { ...frame, x: frame.x + offsetX, y: frame.y + offsetY }
      : {
          x: 8 + (index % 8) * 108,
          y: bottom + 8 + Math.floor(index / 8) * 36,
          width: 100,
          height: 28,
        };
    return {
      id: 'native-ref-' + ref,
      type: 'native',
      name: b.primaryName,
      ...drawn,
      ...(b.identifier !== undefined ? { scriptIdentifier: b.identifier } : {}),
      ...(b.source !== undefined ? { scriptSource: b.source } : {}),
      nativeOrigin: {
        ref,
        kind,
        role,
        secondaryName,
        applyLabelBeforeDeactivations,
        ...nativeFlagsOf(b),
        ...(b.autoloadRenamesRaw === undefined ? {} : { autoloadRenamesRaw: b.autoloadRenamesRaw }),
        ...(b.chartRaw === undefined ? {} : { chartRaw: b.chartRaw }),
        ...(b.actionTypeRaw !== undefined ? { actionTypeRaw: b.actionTypeRaw } : {}),
        ...(b.scriptRegularExpression !== undefined
          ? { scriptRegularExpression: b.scriptRegularExpression } : {}),
        ...(b.shortcut ? { shortcut: b.shortcut } : {}),
        ...(hasUnreadableShortcut && !b.shortcut
          ? {
              shortcutReadStatus:
                b.shortcut === null
                  ? ('unreadable' as const)
                  : ('unassigned' as const),
            }
          : {}),
        ...(sourceTiming !== undefined ? { sourceTiming } : {}),
        ...(appearance ? { appearance } : {}),
        frame,
      },
    };
  });
  const {
    omittedWindowFields,
    omittedButtonFields,
    omittedScriptFields,
    omittedLinkFields,
  } = s.diagnostics;
  return {
    version: 4,
    layout: {
      id,
      name,
      canvasWidth: Math.max(160, ...buttons.map((b) => b.x + b.width + 8)),
      canvasHeight: Math.max(80, ...buttons.map((b) => b.y + b.height + 8)),
      buttons,
      nativeDraft: {
        format: 'sportscode-edit-only-v1',
        archiveProfile: s.archiveProfile,
        ...(s.defaultLeadSeconds !== undefined
          ? { defaultLeadSeconds: s.defaultLeadSeconds }
          : {}),
        ...(s.mergeInstancesDuringCoding !== undefined
          ? { mergeInstancesDuringCoding: s.mergeInstancesDuringCoding } : {}),
        ...(s.isReadOnly !== undefined ? { isReadOnly: s.isReadOnly } : {}),
        ...(s.windowOpacityRaw !== undefined ? { windowOpacityRaw: s.windowOpacityRaw } : {}),
        ...(s.linkVisibilityModeRaw !== undefined ? { linkVisibilityModeRaw: s.linkVisibilityModeRaw } : {}),
        ...(s.backgroundImageFillTypeRaw !== undefined ? { backgroundImageFillTypeRaw: s.backgroundImageFillTypeRaw } : {}),
        ...(s.rememberedWindowFrameRaw ? { rememberedWindowFrameRaw: s.rememberedWindowFrameRaw } : {}),
        ...(s.showIPadGuidesRaw !== undefined ? { showIPadGuidesRaw: s.showIPadGuidesRaw } : {}),
        ...(s.canvasAppearance ? { appearance: s.canvasAppearance } : {}),
        links: s.links,
        omittedWindowFields,
        omittedButtonFields,
        omittedScriptFields,
        omittedLinkFields,
        offsetX,
        offsetY,
        fallbackRefs,
      },
    },
  };
}
