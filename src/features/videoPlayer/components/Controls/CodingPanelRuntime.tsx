import { forwardRef, useImperativeHandle, useLayoutEffect } from 'react';
import type {
  EnhancedCodePanelHandle,
  EnhancedCodePanelProps,
} from './EnhancedCodePanel.types';
import { useEnhancedCodePanelController } from './hooks/useEnhancedCodePanelController';

import type { WriterSession, WriterPort } from './hooks/useAdditionalWriter';

interface ExtraProps {
  owner: EnhancedCodePanelProps;
  session: WriterSession;
  onRecording: (pending: boolean) => void;
}

const SecondWriter = forwardRef<WriterPort, ExtraProps>(
  ({ owner, session, onRecording }, ref) => {
    const { receive, recording, viewProps } = useEnhancedCodePanelController(
      {
        ...owner,
        // The package and timeline continue to use the primary document's keys.
        onActiveLayoutChange: undefined,
        onRecordingLayoutChange: undefined,
        labelNavigation: undefined,
        onLabelStep: undefined,
        selectedIds: [],
        selectedTimelineLabels: [],
      },
      session,
    );
    useImperativeHandle(ref, () => ({ receive, recording }), [
      receive,
      recording,
    ]);
    useLayoutEffect(
      () => onRecording(viewProps.isRecording),
      [onRecording, viewProps.isRecording],
    );
    return null;
  },
);
SecondWriter.displayName = 'SecondWriter';

export const CodingPanelRuntime = forwardRef<
  EnhancedCodePanelHandle,
  EnhancedCodePanelProps
>((props, ref) => {
  const { triggerAction, recording, additional } =
    useEnhancedCodePanelController(props);

  useImperativeHandle(
    ref,
    () => ({
      triggerAction,
      get isRecording() {
        return recording() || Boolean(additional.port.current?.recording());
      },
    }),
    [triggerAction, recording, additional.port],
  );

  return additional.session ? (
    <SecondWriter
      key={additional.session.token}
      ref={additional.port}
      owner={props}
      session={additional.session}
      onRecording={additional.setPending}
    />
  ) : null;
});

CodingPanelRuntime.displayName = 'CodingPanelRuntime';
