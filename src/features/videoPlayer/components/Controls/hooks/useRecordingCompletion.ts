import { useCallback } from 'react';
import { resolveRecordingRange } from '../domain/recordingRange';
import type { ActiveRecordingSession, RecordedCodeInstance } from './useActiveRecordings';
import type { LabelSelectionsMap } from './useLabelSelections';

type AddTimelineData = (
  actionName: string,
  startTime: number,
  endTime: number,
  memo: string,
  actionType?: string,
  actionResult?: string,
  labels?: Array<{ name: string; group: string }>,
  color?: string,
  mergeOverlaps?: boolean,
) => void | string;

export type CompleteRecording = (
  actionName: string,
  labelsPatch?: Record<string, string>,
  endOverride?: number,
  disposition?: 'close' | 'cancel',
) => void;

interface UseRecordingCompletionParams {
  activeRecordingsRef: React.RefObject<Record<string, ActiveRecordingSession>>;
  getCodingDuration: () => number | null;
  addTimelineData: AddTimelineData;
  onClosed?: (name:string,session:ActiveRecordingSession,id?:string)=>void;
  mergeOverlaps?: boolean;
  lastRecorded?: React.RefObject<RecordedCodeInstance | null>;
  getCurrentTime: () => number | null;
  labelSelectionsRef: React.MutableRefObject<LabelSelectionsMap>;
  updateLabelSelections: (
    updater:
      | LabelSelectionsMap
      | ((prev: LabelSelectionsMap) => LabelSelectionsMap),
  ) => void;
  setPrimaryAction: React.Dispatch<React.SetStateAction<string | null>>;
  recentActionsRef: React.MutableRefObject<string[]>;
  setActiveRecordings: React.Dispatch<
    React.SetStateAction<Record<string, ActiveRecordingSession>>
  >;
}

export const useRecordingCompletion = ({
  addTimelineData,
  onClosed,
  mergeOverlaps,
  lastRecorded,
  activeRecordingsRef,
  getCodingDuration,
  getCurrentTime,
  labelSelectionsRef,
  updateLabelSelections,
  setPrimaryAction,
  recentActionsRef,
  setActiveRecordings,
}: UseRecordingCompletionParams): CompleteRecording => {
  return useCallback(
    (
      actionName: string,
      labelsPatch?: Record<string, string>,
      endOverride?: number,
      disposition: 'close' | 'cancel' = 'close',
    ) => {
      const prev = activeRecordingsRef.current;
      const session = prev[actionName];
      if (!session) return;

      const endTime = endOverride ?? getCurrentTime();
      if (endTime === null) return;
      // Claim the session before publishing it. A repeat click or React's
      // StrictMode effects cannot publish the same session a second time.
      const next = { ...prev };
      delete next[actionName];
      setActiveRecordings(next);

      const pendingLabels = labelSelectionsRef.current[actionName];
      updateLabelSelections((prevLabels) => {
        const nextLabels = { ...prevLabels };
        delete nextLabels[actionName];
        return nextLabels;
      });
      setPrimaryAction((prevPrimary) =>
        prevPrimary === actionName ? null : prevPrimary,
      );
      recentActionsRef.current = recentActionsRef.current.filter(
        (name) => name !== actionName,
      );
      if (disposition === 'cancel') {
        onClosed?.(actionName,session);
        if (lastRecorded) lastRecorded.current = null;
        return;
      }

      const range = resolveRecordingRange({
        startTime: session.startTime,
        endTime: session.automatic
          ? Math.max(
              session.startTime,
              Math.min(endTime, session.automatic.deadline),
            )
          : endTime,
        leadTimeSeconds: session.leadTimeSeconds,
        lagTimeSeconds: session.automatic ? 0 : session.lagTimeSeconds,
        maxTime: session.automatic
          ? (getCodingDuration() ?? undefined)
          : undefined,
      });

      const labelsMap = {
        ...(pendingLabels ?? {}),
        ...(session.labelGate==='blocked' ? {} : labelsPatch),
      };
      const labels = Object.entries(labelsMap).map(([group, name]) => ({
        name,
        group,
      }));

      for (const name of session.ungroupedLabels ?? []) {
        labels.push({ group: '', name });
      }

      for (const { group, name } of session.trackedLabels ?? []) {
        if (!labels.some(label => label.group === group && label.name === name))
          labels.push({ group, name });
      }

      // メインアクションをタイムラインに追加（色付き）
      const id = addTimelineData(
        actionName,
        range.startTime,
        range.endTime,
        session.liveNote?.text ?? '',
        undefined,
        undefined,
        labels.length > 0 ? labels : undefined,
        session.color,
        ...(mergeOverlaps && session.source ? [true] : []),
      );

      onClosed?.(actionName,session,typeof id === 'string' ? id : undefined);
      if (lastRecorded) {
        lastRecorded.current =
          typeof id === 'string' &&
          session.source && session.labelGate!=='blocked' &&
          !session.activateTargets.length
            ? { scope: session.source.scope, id }
            : null;
      }

      // Activateリンクのターゲットも同じ時間範囲で追加（ターゲットの色付き）
      session.activateTargets.forEach((targetName) => {
        addTimelineData(
          targetName,
          range.startTime,
          range.endTime,
          '',
          undefined,
          undefined,
          undefined,
          session.activateTargetColors[targetName],
          ...(mergeOverlaps && session.source ? [true] : []),
        );
      });
    },
    [
      activeRecordingsRef,
      addTimelineData,
      onClosed,
      mergeOverlaps,
      lastRecorded,
      getCodingDuration,
      getCurrentTime,
      labelSelectionsRef,
      recentActionsRef,
      setActiveRecordings,
      setPrimaryAction,
      updateLabelSelections,
    ],
  );
};
