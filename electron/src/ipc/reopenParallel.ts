import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isPlainObject } from './ipcPayloadGuards';
import { readReportPackages } from './reportPackage';
import { canCompare } from './reportParallel';
import { playable } from './reportPlaylist';
import type { MediaTimeline } from '../../../src/shared/media/mediaTimeline';

function check(value: unknown): asserts value {
  if (!value) throw Error('Unavailable synchronized views');
}

// Reuse the complete Main-side acceptance path. Only the existing first
// pair may locate the package. Saved data cannot add a path or a clock.
export async function reopenParallel(
  pair: string[],
  input: unknown,
): Promise<MediaTimeline[]> {
  check(pair.length === 2 && isPlainObject(input));
  const { start, end, count, fingerprint } = input;
  check(
    typeof start === 'number' &&
      start >= 0 &&
      typeof end === 'number' &&
      end > start &&
      end <= 86400 &&
      typeof count === 'number' &&
      count >= 3 &&
      count <= 8 &&
      typeof fingerprint === 'string' &&
      /^[0-9a-f]{64}$/.test(fingerprint),
  );
  const file = pair[0];
  check(
    path.isAbsolute(file) &&
      path.normalize(file) === file &&
      !/^[/\\]{2}/.test(file),
  );
  let dir = path.dirname(file);
  while (!/\.(stpkg|scvideo)$/i.test(dir)) {
    const next = path.dirname(dir);
    check(next !== dir);
    dir = next;
  }
  let selected: Parameters<typeof playable>[0] | undefined;
  await readReportPackages([dir], undefined, (pkg, root, verify) => {
    selected = { pkg, root, verify };
  });
  check(
    selected &&
      canCompare(selected.pkg) &&
      selected.pkg.angles.length === count,
  );
  const angles = selected.pkg.angles;
  const media = await playable(
    selected,
    angles.map((_, i) => i),
    false,
    true,
  );
  check(media.parallelViews?.fingerprint === fingerprint);
  const [scene] = media.parts(start, end);
  check(
    scene && scene.primary.file === file && scene.secondary?.file === pair[1],
  );
  await media.verify();
  return angles.map(({ offsetSeconds, clips }) => ({
    offsetSeconds,
    clips: clips.map((c) => ({
      ...c,
      source: fileURLToPath(c.source),
    })),
  }));
}
