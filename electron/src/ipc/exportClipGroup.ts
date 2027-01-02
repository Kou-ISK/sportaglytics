import { verifyMixedClip } from './exportMixedClips';
import { runFfmpegProcess, writeJoin } from './exportFfmpegProcess';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeSlideFrame } from './exportMeetingSlide';
import * as fs from 'node:fs/promises';
import type { ClipExportItem } from './exportHandlers.types';
import { concatFiles } from './exportFfmpegRunners';
import type { PreparedClipRenderer } from './exportPreparedClipRenderer';

interface ExportClipGroupOptions {
  clips: ClipExportItem[];
  outputPath: string;
  renderClip: PreparedClipRenderer;
  getFfmpegPath: () => string;
  getDuration: (clip: ClipExportItem) => number;
  onRenderStart: (index: number) => void;
  onRenderProgress: (fraction: number, duration: number, index: number) => void;
  onRendered: (duration: number, index: number) => void;
  onJoinStart: () => void;
  onJoinProgress: (fraction: number, duration: number) => void;
  onCompleted: (duration: number) => void;
}

/** A single final clip keeps publication inside its renderer's ownership. */
export const renderExportClipGroup = async (
  options: ExportClipGroupOptions,
): Promise<void> => {
  const { clips, outputPath } = options;
  if (!clips.length) throw new Error('No clips to export');
  const duration = clips.reduce(
    (sum, clip) => sum + options.getDuration(clip),
    0,
  );
  const mixed = clips.length > 1 ? await options.renderClip.planJoin?.(clips) : undefined;
  if (mixed?.graph) {
    let index = 0;
    options.onRenderStart(index);
    const advance = (fraction: number) => {
      while (index < mixed.clips.length) {
        const clip = mixed.clips[index];
        const part = (fraction * duration - clip.start) / clip.duration;
        if (fraction < 1 && part < 1) {
          options.onRenderProgress(Math.max(0, part), clip.duration, index);
          break;
        }
        options.onRendered(clip.duration, index++);
        if (index < mixed.clips.length) options.onRenderStart(index);
      }
    };
    await runFfmpegProcess(options.getFfmpegPath, [...mixed.graph.args, outputPath], {
      durationSeconds: duration,
      onProgress: advance,
    });
    advance(1);
    options.onJoinStart();
    await verifyMixedClip(outputPath, mixed.graph);
    options.onCompleted(duration);
    return;
  }
  if (mixed) {
    // The input paths belong to the source owner. Only writeJoin owns the
    // numbered MOVs. Never put an original or shared input in temps.
    await writeJoin(options.getFfmpegPath, outputPath, { mixed }, {
      durationSeconds: duration,
      onProgress: (fraction) => options.onJoinProgress(fraction, duration),
    }, options);
    options.onCompleted(duration);
    return;
  }
  const temps: string[] = [];
  const meetingDir = clips.length > 1 && clips.some((clip) => clip.slideFrame)
    ? await fs.mkdtemp(join(tmpdir(), 'sportag-meeting-')) : undefined;
  try {
    const slides = new Set<number>();
    for (const [index, clip] of clips.entries()) {
      options.onRenderStart(index);
      const clipDuration = options.getDuration(clip);
      if (meetingDir && clip.slideFrame) {
        // Use the vetted PNG directly during normalization. Rendering it to
        // MP4 first would introduce another video encode and AAC priming.
        const target = join(meetingDir, index + '.png');
        temps.push(target);
        await writeSlideFrame(target, clip.slideFrame);
        slides.add(index);
        options.onRendered(clipDuration, index);
        continue;
      }
      const rendered = await options.renderClip(
        clip,
        clips.length === 1 ? outputPath : undefined,
        (fraction) => options.onRenderProgress(fraction, clipDuration, index),
        // Windows has no O_NOFOLLOW: write directly to the transaction's
        // exclusive staging path instead of using the unsupported safe copy.
        clips.length === 1 && process.platform !== 'win32',
      );
      if (clips.length > 1) temps.push(rendered);
      options.onRendered(clipDuration, index);
    }
    if (clips.length > 1) {
      options.onJoinStart();
      await concatFiles(options.getFfmpegPath, temps, outputPath, {
        slides,
        durationSeconds: duration,
        clipDurations: clips.map(options.getDuration),
        onProgress: (fraction) => options.onJoinProgress(fraction, duration),
      });
    }
    options.onCompleted(duration);
  } finally {
    await Promise.all(
      temps.map((file) => fs.unlink(file).catch(() => undefined)),
    );
    if (meetingDir) await fs.rmdir(meetingDir);
  }
};
