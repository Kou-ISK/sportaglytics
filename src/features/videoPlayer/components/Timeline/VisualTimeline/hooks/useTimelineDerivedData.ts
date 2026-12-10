import { formatTimelineTime } from '../domain/formatTimelineTime';
import { visibleTimeMarkers } from '../domain/timelineZoom';
import { useMemo } from 'react';
import type {
  TimelineData,
  TimelineRow,
} from '../../../../../../types/timeline/core';

interface UseTimelineDerivedDataParams {
  timeline: TimelineData[];
  rows: TimelineRow[];
  maxSec: number;
  zoomScale: number;
  containerWidth: number;
  scrollLeft: number;
}

export const useTimelineDerivedData = ({
  timeline,
  rows,
  maxSec,
  zoomScale,
  containerWidth,
  scrollLeft,
}: UseTimelineDerivedDataParams): {
  groupedByAction: Record<string, TimelineData[]>;
  rows: TimelineRow[];
  actionNames: string[];
  firstTeamName: string | undefined;
  formatTime: (seconds: number) => string;
  timeMarkers: number[];
} => {
  const groupedByAction = useMemo(() => {
    const groups: Record<string, TimelineData[]> = {};
    for (const item of timeline) {
      if (!groups[item.actionName]) {
        groups[item.actionName] = [];
      }
      groups[item.actionName].push(item);
    }
    return groups;
  }, [timeline]);

  const actionNames = useMemo(() => rows.map((row) => row.name), [rows]);

  const firstTeamName = useMemo(
    () => actionNames[0]?.split(' ')[0],
    [actionNames],
  );

  const formatTime = formatTimelineTime;

  const timeMarkers = useMemo(
    () => visibleTimeMarkers(maxSec, containerWidth, zoomScale, scrollLeft),
    [maxSec, containerWidth, zoomScale, scrollLeft],
  );

  return {
    groupedByAction,
    rows,
    actionNames,
    firstTeamName,
    formatTime,
    timeMarkers,
  };
};
