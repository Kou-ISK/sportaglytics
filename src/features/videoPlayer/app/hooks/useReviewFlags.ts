import { useMemo, type Dispatch, type SetStateAction } from 'react';
import type { FlagPreferences } from '../../../../types/settings/reviewFlags';
import type { TimelineData } from '../../../../types/timeline/core';
import type { HotkeyConfig } from '../../../../types/settings/coreTypes';
import { getKeyboardPlatform } from '../../../../utils/platformShortcut';
import { useGlobalHotkeys } from '../../../../hooks/useGlobalHotkeys';
import {
  matchesHotkeyEvent,
  parseElectronKey,
} from '../../../../hooks/globalHotkeyUtils';
import {
  chordId,
  reservedRecordingKey,
  suppressRecordingInput,
} from '../recordingKeyOwnership';
import { isFlagName } from '../../../../types/timeline/reviewFlags';

export function findReviewClip(
  items: TimelineData[],
  clip: TimelineData,
): TimelineData | undefined {
  const matches = items.filter((i) => i.id === clip.id);
  const item = matches[0];
  return matches.length === 1 &&
    item.startTime === clip.startTime &&
    item.endTime === clip.endTime &&
    item.actionName === clip.actionName
    ? item
    : undefined;
}

export function markReviewClip(
  items: TimelineData[],
  clip: TimelineData,
  name: string,
  remove = false,
): TimelineData[] {
  const target = findReviewClip(items, clip);
  const flags = target?.reviewFlags ?? [];
  if (!target || !isFlagName(name) || flags.includes(name) !== remove)
    return items;
  const reviewFlags = remove
    ? flags.filter((f) => f !== name)
    : [...flags, name];
  return items.map((i) => (i === target ? { ...i, reviewFlags } : i));
}

export interface ReviewFlagOptions {
  prefs?: FlagPreferences;
  timeline: TimelineData[];
  setTimeline: Dispatch<SetStateAction<TimelineData[]>>;
  currentClip: () => TimelineData | undefined;
  reserved: HotkeyConfig[];
  editable: () => boolean;
}

export function useReviewFlags({
  prefs,
  timeline,
  setTimeline,
  currentClip,
  reserved,
  editable,
}: ReviewFlagOptions): {
  target: TimelineData | undefined;
  mark: (name: string, remove?: boolean) => void;
} {
  const current = prefs?.enabled && editable() ? currentClip() : undefined;
  const target = useMemo(
    () => current && findReviewClip(timeline, current),
    [timeline, current],
  );
  const mark = (name: string, remove = false): void => {
    if (
      !prefs?.enabled ||
      !target ||
      !editable() ||
      currentClip() !== current ||
      (!remove && !prefs.flags.some((f) => f.name === name))
    )
      return;
    setTimeline((items) => markReviewClip(items, target, name, remove));
  };
  const bindings = useMemo(
    () =>
      prefs?.enabled
        ? prefs.flags.flatMap(({ name, key }, i) =>
            key ? [{ id: 'review-flag-' + i, label: name, key }] : [],
          )
        : [],
    [prefs],
  );
  const handlers = Object.fromEntries(
    bindings.map((b) => [b.id, () => mark(b.label)]),
  );
  // Only the owner player handles these shortcuts. A held or delayed event
  // from a detached window must not flag the next scene.
  useGlobalHotkeys(bindings, handlers, undefined, 'default', (event) => {
    if (
      !target ||
      suppressRecordingInput(event) ||
      reservedRecordingKey(event, getKeyboardPlatform())
    )
      return true;
    const matches = (b: HotkeyConfig): boolean =>
      !b.disabled && matchesHotkeyEvent(event, parseElectronKey(b.key));
    return (
      reserved.some((b) => matches(b) || b.recordingKeyId === chordId(event)) ||
      bindings.filter(matches).length !== 1
    );
  });
  return { target, mark };
}
