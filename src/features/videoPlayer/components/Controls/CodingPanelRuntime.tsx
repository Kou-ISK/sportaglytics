import { forwardRef, useImperativeHandle } from 'react';
import type {
  EnhancedCodePanelHandle,
  EnhancedCodePanelProps,
} from './EnhancedCodePanel.types';
import { useEnhancedCodePanelController } from './hooks/useEnhancedCodePanelController';

export const CodingPanelRuntime = forwardRef<
  EnhancedCodePanelHandle,
  EnhancedCodePanelProps
>((props, ref) => {
  const { triggerAction, viewProps } = useEnhancedCodePanelController(props);

  useImperativeHandle(
    ref,
    () => ({
      triggerAction,
      isRecording: viewProps.isRecording,
    }),
    [triggerAction, viewProps.isRecording],
  );

  return null;
});

CodingPanelRuntime.displayName = 'CodingPanelRuntime';
