import type { ClipExportItem } from '../../../shared/clipExport/clipExportTypes';
import { MAX_ANALYSIS_REVIEW_IDS } from '../../../types/ipc/analysisWindow';
import type { PlaylistItem } from '../../../types/playlist/core';

// Expand only the export plan. Leave the Organizer, its numbering, and the
// stored scene identities intact. Never truncate to the first valid subset.
export function sequenceExport(items: PlaylistItem[], clips: ClipExportItem[]) {
  const output: ClipExportItem[] = [];
  if (items.length !== clips.length || !items.some(item => item.parallelViews))
    throw Error('同期比較する場面を選択してください。');
  if (items.reduce((total, item) => total + (item.parallelViews?.count ?? 1), 0) > MAX_ANALYSIS_REVIEW_IDS)
    throw Error('全視点のクリップが多すぎます。選択範囲を分けてください。');
  for (const [index, clip] of clips.entries()) {
    const item = items[index];
    const plan = item.parallelViews;
    if (!plan) {
      output.push(clip);
      continue;
    }
    if (clip.id !== item.id || item.slide || clip.slideFrame)
      throw Error('同期比較の場面を確認できません。');
    if (clip.freezeFrames?.length || clip.motionOverlays?.length ||
        clip.chromaKey?.primary || clip.chromaKey?.secondary)
      throw Error('同期比較の描画は他の視点に移せません。エフェクトを外してください。');
    // Only send the saved pair and its identity. Main resolves the ordered
    // cameras and clocks after the user has finished picking the directory.
    output.push({ ...clip, sequenceViews: plan });
  }
  return output;
}
