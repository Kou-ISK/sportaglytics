import { createWriterPair, type WriterPair } from './hooks/useWriterReferences';
import {
  useState,
  forwardRef,
  useImperativeHandle,
  useLayoutEffect,
} from 'react';
import type {
  EnhancedCodePanelHandle,
  EnhancedCodePanelProps,
} from './EnhancedCodePanel.types';
import { useEnhancedCodePanelController } from './hooks/useEnhancedCodePanelController';

import type { WriterSession, WriterPort } from './hooks/useAdditionalWriter';

interface ExtraProps {
  pair: WriterPair;
  owner: EnhancedCodePanelProps;
  session: WriterSession;
  onRecording: (pending: boolean) => void;
}

const SecondWriter = forwardRef<WriterPort, ExtraProps>(
  ({ owner, session, onRecording, pair }, ref) => {
    const destination = session.target
      ? owner.recordingTargets?.bind(session.target)
      : undefined;
    const { receive, recording, viewProps } = useEnhancedCodePanelController(
      {
        ...owner,
        // A retired or unavailable destination must never fall back to the
        // foreground document, even for a timer finishing during a switch.
        ...(session.target
          ? {
              timeline: destination?.timeline,
              addTimelineData:
                destination?.addTimelineData ?? (() => undefined),
              onApplyLabels: destination?.onApplyLabels,
              documentEditable:
                !!destination && owner.documentEditable !== false,
            }
          : {}),
        // The package and timeline continue to use the primary document's keys.
        onActiveLayoutChange: undefined,
        onRecordingLayoutChange: undefined,
        labelNavigation: undefined,
        onLabelStep: undefined,
        selectedIds: [],
        selectedTimelineLabels: [],
      },
      session,
      pair,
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
  const [pair] = useState(createWriterPair);
  const { triggerAction, recording, additional } =
    useEnhancedCodePanelController(props, undefined, pair);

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
      pair={pair}
      owner={props}
      session={additional.session}
      onRecording={additional.setPending}
    />
  ) : null;
});

CodingPanelRuntime.displayName = 'CodingPanelRuntime';
