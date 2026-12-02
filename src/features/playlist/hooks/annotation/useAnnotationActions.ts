import { useCallback } from 'react';
import type {
  AnnotationTarget,
  DrawingObject,
} from '../../../../types/playlist/core';
import { generateAnnotationId } from '../../components/annotationCanvasUtils';

interface UseAnnotationActionsParams {
  isActive: boolean;
  textPosition: { x: number; y: number } | null;
  textInput: string;
  setTextPosition: React.Dispatch<
    React.SetStateAction<{ x: number; y: number } | null>
  >;
  setTextInput: React.Dispatch<React.SetStateAction<string>>;
  color: string;
  strokeWidth: number;
  objects: DrawingObject[];
  setObjects: React.Dispatch<React.SetStateAction<DrawingObject[]>>;
  setCurrentObject: React.Dispatch<React.SetStateAction<DrawingObject | null>>;
  onObjectsChange?: (
    objects: DrawingObject[],
    target?: AnnotationTarget,
  ) => void;
  currentTime?: number;
  target: AnnotationTarget;
  selectedObjectId: string | null;
  setSelectedObjectId: React.Dispatch<React.SetStateAction<string | null>>;
  width: number;
  height: number;
  contentRect?: {
    width: number;
    height: number;
    offsetX: number;
    offsetY: number;
  };
}

export const useAnnotationActions = ({
  isActive,
  textPosition,
  textInput,
  setTextPosition,
  setTextInput,
  color,
  strokeWidth,
  objects,
  setObjects,
  setCurrentObject,
  onObjectsChange,
  currentTime,
  target,
  selectedObjectId,
  setSelectedObjectId,
  width,
  height,
  contentRect,
}: UseAnnotationActionsParams) => {
  const handleTextSubmit = useCallback(() => {
    if (!textPosition || !textInput.trim()) {
      setTextPosition(null);
      setTextInput('');
      return;
    }

    const timestamp = typeof currentTime === 'number' ? currentTime : 0;
    const textObject: DrawingObject = {
      id: generateAnnotationId(),
      type: 'text',
      color,
      strokeWidth,
      startX: textPosition.x,
      startY: textPosition.y,
      text: textInput,
      fontSize: 24,
      timestamp,
      target,
      baseWidth: contentRect?.width ?? width,
      baseHeight: contentRect?.height ?? height,
    };

    const newObjects = [...objects, textObject];
    setObjects(newObjects);
    onObjectsChange?.(newObjects, target);

    setTextPosition(null);
    setTextInput('');
  }, [
    color,
    contentRect?.height,
    contentRect?.width,
    currentTime,
    height,
    objects,
    onObjectsChange,
    setObjects,
    setTextInput,
    setTextPosition,
    strokeWidth,
    target,
    textInput,
    textPosition,
    width,
  ]);

  const handleUndo = useCallback(() => {
    if (objects.length === 0) return;
    const newObjects = objects.slice(0, -1);
    setObjects(newObjects);
    onObjectsChange?.(newObjects, target);
  }, [objects, onObjectsChange, setObjects, target]);

  const handleClear = useCallback(() => {
    setObjects([]);
    setCurrentObject(null);
    onObjectsChange?.([], target);
    setSelectedObjectId(null);
  }, [
    onObjectsChange,
    setCurrentObject,
    setObjects,
    setSelectedObjectId,
    target,
  ]);

  const handleCanvasKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLCanvasElement>): void => {
      if (
        !isActive ||
        event.defaultPrevented ||
        event.nativeEvent.isComposing ||
        event.nativeEvent.keyCode === 229 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        (event.key !== 'Delete' && event.key !== 'Backspace')
      )
        return;
      // Drawing owns deletion even with no selection: don't delete the clip.
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat || !selectedObjectId) return;
      const remaining = objects.filter((obj) => obj.id !== selectedObjectId);
      if (remaining.length !== objects.length) {
        setObjects(remaining);
        onObjectsChange?.(remaining, target);
      }
      setSelectedObjectId(null);
    },
    [
      isActive,
      selectedObjectId,
      objects,
      setObjects,
      onObjectsChange,
      target,
      setSelectedObjectId,
    ],
  );

  return {
    handleCanvasKeyDown,
    handleTextSubmit,
    handleUndo,
    handleClear,
  };
};
