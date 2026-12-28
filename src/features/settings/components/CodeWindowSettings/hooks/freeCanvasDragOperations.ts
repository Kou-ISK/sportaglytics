import { positionLocked } from '../../../../../types/settings/workingAppearance';
import { switchCaption } from '../../../../../shared/codeWindowScript/dynamicSwitch';
import { toggleEdges } from '../../../../../shared/codeWindowScript/toggleEdges';
import { validTransitionLabels, type TransitionEffect } from '../../../../../types/settings/transitionLabels';
import { validIndependentStarts } from '../../../../../types/settings/independentStarts';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';
import {
  createButtonLink,
  DEFAULT_BUTTON_HEIGHT,
  DEFAULT_BUTTON_WIDTH,
  snapToGrid,
} from '../utils';

export const moveSelectedButtons = ({
  layout,
  draggedButton,
  snapshot,
  pointer,
  dragOffset,
  gridSize,
}: {
  layout: CodeWindowLayout;
  draggedButton: CodeWindowButton;
  snapshot: Record<string, { x: number; y: number }>;
  pointer: { x: number; y: number };
  dragOffset: { x: number; y: number };
  gridSize: number;
}) => {
  if (positionLocked(draggedButton)) return layout;
  const primaryStart = snapshot[draggedButton.id] ?? {
    x: draggedButton.x,
    y: draggedButton.y,
  };
  const targetX = snapToGrid(pointer.x - dragOffset.x, gridSize);
  const targetY = snapToGrid(pointer.y - dragOffset.y, gridSize);
  const deltaX = targetX - primaryStart.x;
  const deltaY = targetY - primaryStart.y;

  const updatedButtons = layout.buttons.map((button) => {
    const startPos = snapshot[button.id];
    if (!startPos || positionLocked(button)) return button;
    const nextX = Math.max(
      0,
      Math.min(layout.canvasWidth - button.width, startPos.x + deltaX),
    );
    const nextY = Math.max(
      0,
      Math.min(layout.canvasHeight - button.height, startPos.y + deltaY),
    );
    return { ...button, x: nextX, y: nextY };
  });

  return {
    ...layout,
    buttons: updatedButtons,
  };
};

export const resizeButton = ({
  layout,
  draggedButton,
  pointer,
  gridSize,
}: {
  layout: CodeWindowLayout;
  draggedButton: CodeWindowButton;
  pointer: { x: number; y: number };
  gridSize: number;
}) => {
  const newWidth = snapToGrid(
    Math.max(DEFAULT_BUTTON_WIDTH / 2, pointer.x - draggedButton.x),
    gridSize,
  );
  const newHeight = snapToGrid(
    Math.max(DEFAULT_BUTTON_HEIGHT / 2, pointer.y - draggedButton.y),
    gridSize,
  );
  const updatedButtons = layout.buttons.map((button) =>
    button.id === draggedButton.id
      ? {
          ...button,
          width: Math.min(
            newWidth,
            Math.max(Number.EPSILON, layout.canvasWidth - button.x),
          ),
          height: Math.min(
            newHeight,
            Math.max(Number.EPSILON, layout.canvasHeight - button.y),
          ),
        }
      : button,
  );
  return {
    ...layout,
    buttons: updatedButtons,
  };
};

// Authoring only. Loading an existing document must still preserve the graph.
// Dynamic team substitutions are checked separately at the recording clock.
export function duplicateStartName(layout: CodeWindowLayout, from: string, to: string) {
  const ids = new Set([from, to]);
  for (const link of layout.buttonLinks ?? []) {
    if (link.fromButtonId === from && link.type === 'start') ids.add(link.toButtonId);
  }
  const names = new Set<string>();
  for (const b of layout.buttons) {
    if (!ids.has(b.id) || b.type === 'label') continue;
    if (names.has(b.name)) return true;
    names.add(b.name);
  }
  return false;
}

export const addLayoutLink = ({
  layout,
  fromButtonId,
  toButtonId,
  linkType,
}: {
  layout: CodeWindowLayout;
  fromButtonId: string;
  toButtonId: string;
  linkType: 'exclusive' | 'start' | 'activate' | 'deactivate' | TransitionEffect;
}) => {
  if (
    layout.buttons.some(
      (button) =>
        (button.type === 'native'||button.type==='inactive'||button.type==='movie') &&
        (button.id === fromButtonId || button.id === toButtonId),
    )
  )
    return null;
  if (linkType === 'start' && duplicateStartName(layout, fromButtonId, toButtonId)) return null;
  const existingLink = layout.buttonLinks?.find(
    (link) =>
      (link.fromButtonId === fromButtonId && link.toButtonId === toButtonId) ||
      (link.fromButtonId === toButtonId && link.toButtonId === fromButtonId),
  );
  if (existingLink) {
    return null;
  }

  const from = layout.buttons.find((button) => button.id === fromButtonId);
  const to = layout.buttons.find((button) => button.id === toButtonId);
  if (!from || !to || from === to || from.nativeOrigin || to.nativeOrigin) return null;
  if ((from.type === 'toggle' || to.type === 'toggle') &&
      (from.type !== 'toggle' || to.type !== 'toggle' || linkType !== 'exclusive' ||
       !((toggleEdges(layout).has(from.id) && toggleEdges(layout).has(to.id)) ||
         (!layout.nativeDraft && from.scriptSource && to.scriptSource &&
          switchCaption(from.scriptSource) && switchCaption(to.scriptSource))))) return null;
  // Only the first mixed exclusive link opts the label into ID routing.
  // Loading an old layout or adding to a pre-existing graph must never
  // reinterpret another edge, including legacy start/stop behavior.
  const label =
    from.type === 'label' && to.type === 'action'
      ? from
      : to.type === 'label' && from.type === 'action'
        ? to
        : undefined;
  const restrictLabel =
    linkType === 'exclusive' &&
    label &&
    !layout.buttonLinks?.some(
      (link) => link.fromButtonId === label.id || link.toButtonId === label.id,
    );
  const newLink = createButtonLink(fromButtonId, toButtonId, linkType);
  const next = {
    ...layout,
    buttons: restrictLabel
      ? layout.buttons.map((button) =>
          button === label
            ? { ...button, labelTargetMode: 'linked' as const }
            : button,
        )
      : layout.buttons,
    buttonLinks: [...(layout.buttonLinks || []), newLink],
  };
  return validIndependentStarts(next) && validTransitionLabels(next) ? next : null;
};

export const removeButtonAndRelatedLinks = ({
  layout,
  buttonId,
}: {
  layout: CodeWindowLayout;
  buttonId: string;
}) => {
  return {
    ...layout,
    buttons: layout.buttons.filter((button) => button.id !== buttonId),
    buttonLinks: layout.buttonLinks?.filter(
      (link) => link.fromButtonId !== buttonId && link.toButtonId !== buttonId,
    ),
  };
};
