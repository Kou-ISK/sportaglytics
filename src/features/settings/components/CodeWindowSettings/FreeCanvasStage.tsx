import { nativeCodeWindowColor } from '../../../../components/ui/composites/nativeCodeWindowAppearance';
import React from 'react';
import { Box } from '@mui/material';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../types/settings/coreTypes';
import { DEFAULT_BUTTON_COLORS } from './types';
import { FreeCanvasButton } from './FreeCanvasButton';
import { FreeCanvasEmptyState } from './FreeCanvasEmptyState';
import { FreeCanvasLinkLayer } from './FreeCanvasLinkLayer';

interface FreeCanvasStageProps {
  canvasRef: React.RefObject<HTMLDivElement | null>;
  layout: CodeWindowLayout;
  dragMode: 'move' | 'resize' | 'link' | null;
  draggedButton: CodeWindowButton | null;
  linkStartButton: CodeWindowButton | null;
  selectedButtonIds: string[];
  links: React.ReactNode;
  draggingLink: React.ReactNode;
  rangeSelectionBox: {
    x: number;
    y: number;
    width: number;
    height: number;
  } | null;
  onCanvasMouseDown: (event: React.MouseEvent) => void;
  onCanvasClick: (event: React.MouseEvent) => void;
  onMouseMove: (event: React.MouseEvent) => void;
  onMouseUp: (event: React.MouseEvent) => void;
  onContextMenu: (event: React.MouseEvent) => void;
  onButtonMouseDown: (
    event: React.MouseEvent,
    button: CodeWindowButton,
    mode: 'move' | 'resize' | 'link',
  ) => void;
  onButtonRightMouseDown: (
    event: React.MouseEvent,
    button: CodeWindowButton,
  ) => void;
  onButtonInspect?: (button: CodeWindowButton) => void;
  onDeleteButton: (buttonId: string) => void;
}

export const FreeCanvasStage = ({
  canvasRef,
  layout,
  dragMode,
  draggedButton,
  linkStartButton,
  selectedButtonIds,
  links,
  draggingLink,
  rangeSelectionBox,
  onCanvasMouseDown,
  onCanvasClick,
  onMouseMove,
  onMouseUp,
  onContextMenu,
  onButtonMouseDown,
  onButtonRightMouseDown,
  onButtonInspect,
  onDeleteButton,
}: FreeCanvasStageProps) => {
  return (
    <Box
      ref={canvasRef}
      onMouseDown={onCanvasMouseDown}
      onClick={onCanvasClick}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      onContextMenu={onContextMenu}
      sx={{
        position: 'relative',
        width: layout.canvasWidth,
        height: layout.canvasHeight,
        backgroundColor:
          nativeCodeWindowColor(layout.nativeDraft?.appearance?.fill) ??
          'transparent',
        borderRadius: 0,
        border: '1px dashed',
        borderColor: 'divider',
        overflow: 'hidden',
        cursor: dragMode === 'link' ? 'crosshair' : 'default',
      }}
    >
      {rangeSelectionBox && (
        <Box
          sx={{
            position: 'absolute',
            left: rangeSelectionBox.x,
            top: rangeSelectionBox.y,
            width: rangeSelectionBox.width,
            height: rangeSelectionBox.height,
            border: '1px solid',
            borderColor: 'primary.main',
            backgroundColor: 'primary.main',
            opacity: 0.12,
            pointerEvents: 'none',
            zIndex: 30,
          }}
        />
      )}

      <FreeCanvasLinkLayer
        width={layout.canvasWidth}
        height={layout.canvasHeight}
        links={links}
        draggingLink={draggingLink}
      />

      {layout.buttons.map((button) => {
        const isSelected = selectedButtonIds.includes(button.id);
        const isDragging =
          draggedButton?.id === button.id && dragMode === 'move';
        const isLinkSource = linkStartButton?.id === button.id;
        const buttonColor = button.color || DEFAULT_BUTTON_COLORS[button.type];

        return (
          <FreeCanvasButton
            key={button.id}
            button={button}
            isSelected={isSelected}
            isDragging={isDragging}
            isLinkSource={isLinkSource}
            buttonColor={buttonColor}
            onMouseDown={(event) => onButtonMouseDown(event, button, 'move')}
            onRightMouseDown={(event) => onButtonRightMouseDown(event, button)}
            onInspect={() => onButtonInspect?.(button)}
            onDelete={() => onDeleteButton(button.id)}
            onResizeMouseDown={(event) =>
              onButtonMouseDown(event, button, 'resize')
            }
          />
        );
      })}

      {layout.buttons.length === 0 && <FreeCanvasEmptyState />}
    </Box>
  );
};
