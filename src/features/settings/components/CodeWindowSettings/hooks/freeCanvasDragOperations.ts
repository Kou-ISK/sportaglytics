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
    if (!startPos) return button;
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

export const findTargetButton = ({
  layout,
  sourceButtonId,
  pointer,
}: {
  layout: CodeWindowLayout;
  sourceButtonId: string;
  pointer: { x: number; y: number };
}) => {
  const toggle = layout.buttons.find(b => b.id === sourceButtonId)?.type === 'toggle';
  return layout.buttons.find((button) => {
    return (
      button.type !== 'native' && (button.type === 'toggle') === toggle &&
      button.id !== sourceButtonId &&
      pointer.x >= button.x &&
      pointer.x <= button.x + button.width &&
      pointer.y >= button.y &&
      pointer.y <= button.y + button.height
    );
  });
};

export const addLayoutLink = ({
  layout,
  fromButtonId,
  toButtonId,
  linkType,
}: {
  layout: CodeWindowLayout;
  fromButtonId: string;
  toButtonId: string;
  linkType: 'exclusive' | 'activate' | 'deactivate';
}) => {
  if (
    layout.buttons.some(
      (button) =>
        button.type === 'native' &&
        (button.id === fromButtonId || button.id === toButtonId),
    )
  )
    return null;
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
  if (!from || !to || from === to) return null;
  if ((from.type === 'toggle' || to.type === 'toggle') &&
      (from.type !== 'toggle' || to.type !== 'toggle' || linkType !== 'exclusive' ||
       from.scriptSource?.trim() || to.scriptSource?.trim())) return null;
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
  return {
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
