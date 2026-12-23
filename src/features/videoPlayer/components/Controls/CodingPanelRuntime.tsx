import {
  createWriterGroup,
  type WriterGroup,
} from './hooks/useWriterReferences';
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
  registry: WriterGroup;
  owner: EnhancedCodePanelProps;
  session: WriterSession;
  onRecording: (token: string, pending: boolean) => void;
}

const ExtraWriter = forwardRef<WriterPort, ExtraProps>(
  ({ owner, session, onRecording, registry }, ref) => {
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
              timelineRows: destination?.timelineRows,
              timeline: destination?.timeline,
              addTimelineData:
                destination?.addTimelineData ?? (() => undefined),
              populateCodeRows: destination?.populateCodeRows,
              bindRecordingNote: destination?.bindRecordingNote,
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
        selectedIds: undefined,
        selectedTimelineLabels: undefined,
      },
      session,
      registry,
    );
    useImperativeHandle(ref, () => ({ receive, recording }), [
      receive,
      recording,
    ]);
    useLayoutEffect(
      () => onRecording(session.token, viewProps.isRecording),
      [onRecording, session.token, viewProps.isRecording],
    );
    return null;
  },
);
ExtraWriter.displayName = 'ExtraWriter';

export const CodingPanelRuntime = forwardRef<
  EnhancedCodePanelHandle,
  EnhancedCodePanelProps
>((props, ref) => {
  const [registry] = useState(createWriterGroup);
  const { triggerAction, recording, additional } =
    useEnhancedCodePanelController(props, undefined, registry);

  useImperativeHandle(
    ref,
    () => ({
      triggerAction,
      get hasUnsavedWriters() {
        return additional.sessions.some((session) => session.binding.dirty);
      },
      get isRecording() {
        return (
          recording() ||
          additional.sessions.some((s) => s.port.current?.recording())
        );
      },
    }),
    [triggerAction, recording, additional.sessions],
  );

  return (
    <>
      {additional.sessions.map((session) => (
        <ExtraWriter
          key={session.token}
          ref={session.port}
          registry={registry}
          owner={props}
          session={session}
          onRecording={additional.setPending}
        />
      ))}
    </>
  );
});

CodingPanelRuntime.displayName = 'CodingPanelRuntime';
