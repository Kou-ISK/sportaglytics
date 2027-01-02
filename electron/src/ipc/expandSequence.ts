import { randomUUID } from 'node:crypto';
import { MAX_ANALYSIS_REVIEW_IDS } from '../../../src/types/ipc/analysisWindow';
import type { ClipExportItem } from './exportHandlers.types';
import { reopenParallel } from './reopenParallel';
import { timelinePlan, type ExportSourcePlan } from './exportVirtualTimelineSource';

// Resolve the complete selection after the folder picker closes. Freeze the
// validated timeline plans so a second config read cannot change the clock.
export async function expandSequence(items: ClipExportItem[], signal?: AbortSignal) {
  const clips: ClipExportItem[] = [];
  const plans = new Map<string, ExportSourcePlan>();
  const count = items.reduce((n,c) => n + (c.sequenceViews?.count ?? 1), 0);
  if (count > MAX_ANALYSIS_REVIEW_IDS) throw Error('全視点のクリップが多すぎます。');
  const unavailable = '同期比較の全視点を確認できません。元の試合と同期設定を確認してください。';
  for (const item of items) {
    signal?.throwIfAborted();
    const {sequenceViews, ...clip} = item;
    if (!sequenceViews) {
      clips.push(item);
      continue;
    }
    const views = await reopenParallel(
      [clip.videoSource!, clip.videoSource2!],
      {...sequenceViews, start:clip.startTime, end:clip.endTime},
    ).catch(() => { throw Error(unavailable); });
    for (const view of views) {
      const videoSource = view.clips[0].source;
      const plan = timelinePlan(videoSource, view);
      const prior = plans.get(videoSource);
      if (prior && JSON.stringify(prior) !== JSON.stringify(plan)) throw Error(unavailable);
      plans.set(videoSource, plan);
      clips.push({ ...clip, id:randomUUID(), videoSource, videoSource2:undefined, angleType:'angle1' });
    }
  }
  signal?.throwIfAborted();
  return {clips, plans};
}
