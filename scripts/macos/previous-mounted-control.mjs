// Diagnostic only. The public baseline is pinned in fetch-pinned-upgrade-image.sh.
// Never treat its results as a release gate for a different binary.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdtemp, realpath, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { mappedProcesses } from './signed-process-boundary.mjs';
import { cleanupSignedDmg } from './signed-dmg-e2e.mjs';

const digest =
  'e6d78fb236b808e1b1063c7949b0d9dab3f83255da3c04a87a4cea3acd76a625';

async function checkImage(image) {
  if ((await realpath(image)) !== image)
    throw Error('Unexpected baseline path');
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(image)) hash.update(chunk);
  if (hash.digest('hex') !== digest) throw Error('Baseline changed');
}

export async function mountedControls(root, launch, mark, operations = {}) {
  const image = join(root, 'release-031/SporTagLytics-0.31.0-arm64.dmg');
  const check = operations.check ?? checkImage;
  const attach =
    operations.attach ??
    ((mount) => {
      execFileSync('/usr/bin/hdiutil', [
        'attach',
        '-readonly',
        '-nobrowse',
        '-mountpoint',
        mount,
        image,
      ]);
    });
  const detach = operations.detach ?? ((mount) => {
    execFileSync('/usr/bin/hdiutil', ['detach', mount], { stdio: 'pipe' });
  });
  const remove = operations.removeMount ?? rmdir;
  const mappings = operations.mapped ?? mappedProcesses;
  for (let trial = 1; trial <= 4; ++trial) {
    const step = 'previous-mounted-' + trial;
    mark('START ' + step);
    // Record each failure at its source. A second failure in finally must
    // never mask the launch failure or forward stderr, paths or exceptions.
    const measure = async (stage, operation) => {
      const start = performance.now();
      let result = 'ok';
      try {
        return await operation();
      } catch (error) {
        const code = error?.code;
        result = ['EBUSY', 'EACCES', 'ENOENT', 'ENOTEMPTY', 'EPERM'].includes(code)
          ? code
          : 'failed';
        throw Error('Public control failed at ' + stage);
      } finally {
        mark('CLOCK ' + step + ' ' + stage + ' ' + result +
          ' ms=' + Math.round(performance.now() - start));
      }
    };
    try {
      await measure('check', () => check(image));
      const mount = await measure('mountpoint', () =>
        mkdtemp(join(root, 'public-control-')),
      );
      let attached = false;
      try {
        await measure('attach', () => attach(mount));
        attached = true;
        await measure('launch', () => launch(mount));
      } finally {
        await cleanupSignedDmg(
          { mount, attached, attachAttempted: true },
          {
            detach: (path) => measure('detach', () => detach(path)),
            removeMount: (path) => measure('rmdir', () => remove(path)),
          },
        ).catch((error) => {
          // Sample only after a failed cleanup, never add a delay before
          // the first unmount. No forced detach or second attempt.
          let count;
          try {
            if (attached) count = mappings(mount)?.size;
          } catch {
            // An unavailable sample is not proof of an empty volume.
          }
          mark('CLOCK ' + step + ' cleanup mapped=' + (count ?? 'na'));
          throw error;
        });
      }
      await measure('recheck', () => check(image));
      mark('PASS ' + step);
    } catch (error) {
      mark('FAIL ' + step);
      throw error;
    }
  }
}
