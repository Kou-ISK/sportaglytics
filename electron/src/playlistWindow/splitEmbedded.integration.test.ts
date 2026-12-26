import { execFileSync } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { expect, it, vi } from 'vitest';
import type { Playlist } from '../../../src/types/playlist/core';
import { loadPlaylistFromPath, savePlaylistToPath } from './storage';

vi.mock('../mediaTools', () => ({
  H264_ENCODER_ARGS: ['-c:v', 'libx264', '-preset', 'fast', '-crf', '20'],
  getFfprobePath: () => process.env.PLAYLIST_TEST_FFPROBE ?? 'ffprobe',
}));
const ffmpeg = process.env.PLAYLIST_TEST_FFMPEG;
const ffprobe = process.env.PLAYLIST_TEST_FFPROBE;
const event = {
  sender: { isDestroyed: () => true },
} as unknown as Electron.IpcMainInvokeEvent;

it.skipIf(!ffmpeg || !ffprobe)(
  'embeds the actual angle clock, split audio, blackout and following part independently of the original',
  async () => {
    if (!ffmpeg || !ffprobe) throw Error('missing tools');
    const root = await mkdtemp(path.join(tmpdir(), 'embed-clock-'));
    try {
      const pkg = path.join(root, 'Game.stpkg');
      const destination = path.join(root, 'Review.stpl');
      const config = path.join(pkg, '.metadata', 'config.json');
      await mkdir(path.dirname(config), { recursive: true });
      const clips = ['red', 'blue'].map((color, i) => ({
        id: color,
        relativePath: color + '.mp4',
        timelineStartSeconds: i * 3 + 1,
        durationSeconds: 2,
      }));
      for (const clip of clips) {
        execFileSync(ffmpeg, [
          '-v',
          'error',
          '-f',
          'lavfi',
          '-i',
          'color=c=' + clip.id + ':s=96x64:r=25:d=2',
          '-f',
          'lavfi',
          '-i',
          'sine=frequency=440:duration=2',
          '-f',
          'lavfi',
          '-i',
          'sine=frequency=880:duration=2',
          '-map',
          '0:v',
          '-map',
          '1:a',
          '-map',
          '2:a',
          '-c:v',
          'libx264',
          '-c:a',
          'aac',
          path.join(pkg, clip.relativePath),
        ]);
      }
      await writeFile(
        config,
        JSON.stringify({ angles: [{ id: 'one', clips }] }),
      );
      const playlist: Playlist = {
        id: 'p',
        type: 'embedded',
        name: 'Test',
        createdAt: 1,
        updatedAt: 1,
        sourcePackagePath: pkg,
        items: [
          [2, 5],
          [4.5, 5.5],
          [3, 4],
        ].map(([startTime, endTime], idx) => ({
          id: 'test' + idx,
          timelineItemId: 'item' + idx,
          actionName: 'Test',
          startTime,
          endTime,
          addedAt: 1,
          videoSource: path.join(pkg, 'red.mp4'),
          note: 'edited',
          labels: [{ group: 'Status', name: 'ok' }],
        })),
      };
      await savePlaylistToPath(destination, playlist, event, ffmpeg);
      const manifest = path.join(destination, 'playlist.json');
      const saved = await readFile(manifest, 'utf8');
      expect(saved).not.toContain('Game.stpkg');
      const files = await readdir(path.join(destination, 'videos'));
      const changed = async (): Promise<void> => {
        await writeFile(config, '{}');
      };
      await expect(
        savePlaylistToPath(destination, playlist, event, ffmpeg, changed),
      ).rejects.toThrow('PLAYLIST_MEDIA_SOURCE_CHANGED');
      expect(await readFile(manifest, 'utf8')).toEqual(saved);
      expect(await readdir(path.join(destination, 'videos'))).toEqual(files);
      await rename(pkg, path.join(root, 'Other'));
      const { items } = await loadPlaylistFromPath(destination);
      expect(items.map((i) => [i.startTime, i.endTime])).toEqual([
        [0, 3],
        [0, 1],
        [0, 1],
      ]);
      expect(items[0]).toMatchObject({
        timelineItemId: 'item0',
        note: 'edited',
        labels: [{ group: 'Status', name: 'ok' }],
      });
      const frame = (index: number, t: number): number[] =>
        Array.from(
          execFileSync(ffmpeg, [
            '-v',
            'error',
            '-ss',
            String(t),
            '-i',
            String(items[index].videoSource),
            '-frames:v',
            '1',
            '-vf',
            'scale=1:1',
            '-pix_fmt',
            'rgb24',
            '-f',
            'rawvideo',
            'pipe:1',
          ]),
        );
      expect(frame(0, 0.5)[0]).toBeGreaterThan(210);
      expect(Math.max(...frame(0, 1.5))).toBeLessThan(12);
      expect(frame(0, 2.5)[2]).toBeGreaterThan(210);
      expect(frame(1, 0.3)[2]).toBeGreaterThan(210);
      expect(Math.max(...frame(2, 0.5))).toBeLessThan(12);
      for (const track of [0, 1])
        for (const second of [0.5, 1.5, 2.5]) {
          const pcm = execFileSync(ffmpeg, [
            '-v',
            'error',
            '-ss',
            String(second),
            '-i',
            String(items[0].videoSource),
            '-map',
            '0:a:' + track,
            '-t',
            '0.2',
            '-ac',
            '1',
            '-ar',
            '8000',
            '-f',
            's16le',
            'pipe:1',
          ]);
          expect(pcm.length).toBeGreaterThan(3000);
          const max = Math.max(
            ...Array.from({ length: 1500 }, (_, i) =>
              Math.abs(pcm.readInt16LE(i * 2)),
            ),
          );
          if (second === 1.5) expect(max).toBeLessThan(10);
          else expect(max).toBeGreaterThan(500);
        }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  60000,
);
