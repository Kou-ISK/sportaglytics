import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import type { ReportPackage } from '../../../src/types/ipc/reportPackage';

// A split native clock needs a new decision on reopening. Never treat a
// previous selection or an untrusted Playlist as renewed consent to it.
export function canCompare(pkg: ReportPackage) {
  return (
    pkg.angles.length >= 3 &&
    pkg.angles.length <= 8 &&
    (pkg.sequence === 'synchronized' ||
      (pkg.sequence === 'native' &&
        pkg.angles.every(
          (a) =>
            a.offsetSeconds === 0 &&
            a.clips.length === 1 &&
            a.clips[0].timelineStartSeconds === 0,
        )))
  );
}

// This compares the ordered layout, not the video bytes. A package identity
// can survive a move. Native sources without one are bound to the same root.
export function parallelSnapshot(
  root: string,
  pkg: ReportPackage,
  id?: string,
) {
  const layout = pkg.angles.map((a) => [
    a.offsetSeconds,
    a.clips.map((c) => [
      path.relative(root, fileURLToPath(c.source)).split(path.sep).join('/'),
      c.timelineStartSeconds,
      c.durationSeconds,
    ]),
  ]);
  return {
    count: pkg.angles.length,
    fingerprint: createHash('sha256')
      .update(JSON.stringify([id ?? root, layout]))
      .digest('hex'),
  };
}
