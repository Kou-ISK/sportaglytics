import type { CodeWindowLayout } from '../../../types/settings/coreTypes';
import type { NativeRgba } from '../../../types/settings/nativeAppearance';
import { isNativeRgba } from '../../../types/settings/nativeAppearance';

function paint(value?: NativeRgba) {
  if (!isNativeRgba(value) || value.a !== 1) return;
  return (
    '#' +
    [value.r, value.g, value.b]
      .map((channel) =>
        Math.round(channel * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

// No scripts, archive IDs, expression results, images, names or shortcuts
// become part of the destination. Only use the explicit stored base fill.
export function buttonPalette(layout: CodeWindowLayout) {
  if (!layout.nativeDraft) return [];
  const fallback = new Set(layout.nativeDraft.fallbackRefs);
  return layout.buttons.flatMap((button, i) => {
    if (button.type !== 'native' || !button.nativeOrigin) return [];
    const origin = button.nativeOrigin;
    const color = paint(origin.appearance?.fill);
    if (!color) return [];
    const textColor = paint(origin.appearance?.name?.color);
    const { width, height } = button;
    const size =
      origin.frame &&
      !fallback.has(origin.ref) &&
      [width, height].every((n) => Number.isFinite(n) && n > 0 && n <= 16384)
        ? { width, height }
        : undefined;
    return [{ index: i + 1, color, textColor, size }];
  });
}

export function applyPaint(
  layout: CodeWindowLayout,
  ids: string[],
  paint: ReturnType<typeof buttonPalette>[number],
  withSize: boolean,
) {
  const chosen = new Set(ids);
  const size = withSize ? paint.size : undefined;
  if (!chosen.size || layout.nativeDraft?.isReadOnly || (withSize && !size))
    return;
  const targets = layout.buttons.filter((b) => chosen.has(b.id));
  if (
    targets.length !== chosen.size ||
    targets.some(
      (b) =>
        b.nativeOrigin ||
        (b.type !== 'action' && b.type !== 'label') ||
        (size &&
          (b.x + size.width > layout.canvasWidth ||
            b.y + size.height > layout.canvasHeight)),
    )
  )
    return;
  return {
    ...layout,
    buttons: layout.buttons.map((b) =>
      !chosen.has(b.id)
        ? b
        : {
            ...b,
            color: paint.color,
            ...(paint.textColor ? { textColor: paint.textColor } : {}),
            ...size,
          },
    ),
  };
}
