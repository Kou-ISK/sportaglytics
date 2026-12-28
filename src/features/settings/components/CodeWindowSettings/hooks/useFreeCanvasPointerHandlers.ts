import { removeCanvasButtons } from '../../../../../types/settings/workingCanvas';
import { recordCanvasEdit } from '../../../../../types/settings/workingAppearance';
import { useCallback, useEffect } from 'react';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';
import {
  addLayoutLink,
  moveSelectedButtons,
  resizeButton,
} from './freeCanvasDragOperations';
import type {
  FreeCanvasDragMode,
  FreeCanvasLinkType,
} from './useFreeCanvasDragState';

interface UseFreeCanvasPointerHandlersParams {
  canvasRef: React.RefObject<HTMLDivElement | null>;
  layout: CodeWindowLayout;
  gridSize: number;
  selectedButtonIds: string[];
  dragMode: FreeCanvasDragMode;
  draggedButton: CodeWindowButton | null;
  dragOffset: { x: number; y: number };
  resizeHandle: 'se' | 'e' | 's' | null;
  linkStartButton: CodeWindowButton | null;
  linkType: FreeCanvasLinkType;
  dragSelectionSnapshot: React.MutableRefObject<
    Record<string, { x: number; y: number }>
  >;
  setLinkEndPos: (position: { x: number; y: number }) => void;
  resetDragState: () => void;
  onLayoutChange: (nextLayout: CodeWindowLayout) => void;
  onSelectButtons: (ids: string[]) => void;
  setSelectedLinkId: (linkId: string | null) => void;
  updateLayoutWithHistory: (layout: CodeWindowLayout) => void;
  getCanvasPosition: (event: React.MouseEvent | MouseEvent) => {
    x: number;
    y: number;
  };
}

const mapLinkType = (
  linkType: FreeCanvasLinkType,
): 'exclusive' | 'activate' | 'start' | 'deactivate' => {
  if (linkType === 'lead') return 'activate';
  if (linkType === 'stop') return 'deactivate';
  if (linkType === 'deactivate' || linkType === 'start') return linkType;
  return 'exclusive';
};

export const useFreeCanvasPointerHandlers = ({
  canvasRef,
  layout,
  gridSize,
  selectedButtonIds,
  dragMode,
  draggedButton,
  dragOffset,
  resizeHandle,
  linkStartButton,
  linkType,
  dragSelectionSnapshot,
  setLinkEndPos,
  resetDragState,
  onLayoutChange,
  onSelectButtons,
  setSelectedLinkId,
  updateLayoutWithHistory,
  getCanvasPosition,
}: UseFreeCanvasPointerHandlersParams) => {
  const handleMouseMove = useCallback(
    (event: React.MouseEvent) => {
      const position = getCanvasPosition(event);

      if (dragMode === 'move' && draggedButton) {
        onLayoutChange(
          recordCanvasEdit(layout, moveSelectedButtons({
            layout,
            draggedButton,
            snapshot: dragSelectionSnapshot.current,
            pointer: position,
            dragOffset,
            gridSize,
          })),
        );
        return;
      }

      if (dragMode === 'resize' && draggedButton && resizeHandle) {
        onLayoutChange(
          recordCanvasEdit(layout, resizeButton({
            layout,
            draggedButton,
            pointer: position,
            gridSize,
          })),
        );
        return;
      }

      if (dragMode === 'link' && linkStartButton) {
        setLinkEndPos(position);
      }
    },
    [
      dragMode,
      dragOffset,
      draggedButton,
      getCanvasPosition,
      gridSize,
      layout,
      linkStartButton,
      onLayoutChange,
      resizeHandle,
      setLinkEndPos,
      dragSelectionSnapshot,
    ],
  );

  const handleMouseUp = useCallback(
    (event: React.MouseEvent) => {
      if (dragMode === 'link' && linkStartButton) {
        // Use the painted surface, including selection z-order and canvas zoom.
        // A drag ending on an ineligible overlay must never link through it.
        const hit = event.target instanceof Element
          ? event.target.closest('[data-code-window-button]') : null;
        const targetId = hit?.getAttribute('data-code-window-button');
        if (hit && targetId && canvasRef.current?.contains(hit) &&
            (linkType !== 'stop' || layout.buttons.some(b => b.id === targetId && b.type === 'action'))) {
          const nextLayout = addLayoutLink({
            layout,
            fromButtonId: linkStartButton.id,
            toButtonId: targetId,
            linkType: mapLinkType(linkType),
          });
          if (nextLayout) {
            updateLayoutWithHistory(nextLayout);
          }
        }
      } else if (
        (dragMode === 'move' || dragMode === 'resize') &&
        draggedButton
      ) {
        updateLayoutWithHistory(layout);
      }

      resetDragState();
    },
    [
      dragMode,
      draggedButton,
      canvasRef,
      layout,
      linkStartButton,
      linkType,
      resetDragState,
      updateLayoutWithHistory,
    ],
  );

  const handleCanvasClick = useCallback(
    (event: React.MouseEvent) => {
      if (event.target !== canvasRef.current) return;
      onSelectButtons([]);
      setSelectedLinkId(null);
    },
    [canvasRef, onSelectButtons, setSelectedLinkId],
  );

  const handleDeleteButton = useCallback(
    (buttonId: string) => {
      updateLayoutWithHistory(
        removeCanvasButtons(layout,[buttonId]),
      );

      if (!selectedButtonIds.includes(buttonId)) return;
      onSelectButtons(selectedButtonIds.filter((id) => id !== buttonId));
    },
    [layout, onSelectButtons, selectedButtonIds, updateLayoutWithHistory],
  );

  const handleSelectLink = useCallback(
    (linkId: string) => {
      setSelectedLinkId(linkId);
      onSelectButtons([]);
    },
    [onSelectButtons, setSelectedLinkId],
  );

  useEffect(() => {
    const handleGlobalMouseUp = () => {
      if (!dragMode) return;
      resetDragState();
    };

    window.addEventListener('mouseup', handleGlobalMouseUp);
    const cancel = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && dragMode === 'link') resetDragState();
    };
    window.addEventListener('blur', handleGlobalMouseUp);
    window.addEventListener('keydown', cancel);
    return () => {
      window.removeEventListener('mouseup', handleGlobalMouseUp);
      window.removeEventListener('blur', handleGlobalMouseUp);
      window.removeEventListener('keydown', cancel);
    };
  }, [dragMode, resetDragState]);

  return {
    handleMouseMove,
    handleMouseUp,
    handleCanvasClick,
    handleDeleteButton,
    handleSelectLink,
  };
};
