// Diagnostic only. The public baseline is pinned in fetch-pinned-upgrade-image.sh.
// Never treat its results as a release gate for a different binary.
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdtemp, realpath, rmdir } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { mappedProcesses } from './signed-process-boundary.mjs';
import { cleanupSignedDmg } from './signed-dmg-e2e.mjs';

const digest =
  'e6d78fb236b808e1b1063c7949b0d9dab3f83255da3c04a87a4cea3acd76a625';

async function sha256(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file, { highWaterMark: 1024 * 1024 }))
    hash.update(chunk);
  return hash.digest('hex');
}

async function checkImage(image) {
  if ((await realpath(image)) !== image)
    throw Error('Unexpected baseline path');
  if (await sha256(image) !== digest) throw Error('Baseline changed');
}

// Compare loader inputs with the verified installation. Sequential reads
// separate the cost of reading compressed image data from executable paging.
// Do not change launch paths, run extra Electron instances, or log file data.
const inputs = [
  ['main', 'MacOS/SporTagLytics'],
  ['framework', 'Frameworks/Electron Framework.framework/Electron Framework'],
  ['archive', 'Resources/app.asar'],
];

export async function compareStartupFiles(installed, mounted, measure, known = new Map()) {
  const file = async (root, path) => {
    const contents = join(root, 'SporTagLytics.app', 'Contents');
    const resolved = await realpath(join(contents, path));
    // The framework uses its Versions/Current symlink inside the bundle.
    if (!resolved.startsWith(contents + sep)) throw Error('Invalid startup file');
    return resolved;
  };
  for (const [phase, path] of inputs) {
    if (!known.has(path)) {
      await measure('installed-' + phase, async () => {
        known.set(path, await sha256(await file(installed, path)));
      });
    }
    await measure(phase, async () => {
      if (await sha256(await file(mounted, path)) !== known.get(path))
        throw Error('Control differs from installation');
    });
  }
}

// Only the pinned public control. Process exit and driver closure have
// their own deadlines and have already been checked. A surviving helper
// can still have a file open without mapping an executable on this volume.
// +D walks only this fresh, read-only mount (no symlink following). Never
// forward process IDs, paths, stderr or the output of a failed command.
export function openVolumeUsers(mount, timeout, run = spawnSync) {
  const sample = run('/usr/sbin/lsof', ['-nP', '-t', '+w', '+D', mount], {
    encoding: 'utf8', timeout, maxBuffer: 65536, stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (sample.error || sample.signal || ![0, 1].includes(sample.status)) return;
  // A partial scan may still report real users (including status 1 in
  // directory mode). Only a warning-free no-match can report zero.
  if (!sample.stdout)
    return sample.status === 1 && sample.stdout === '' && !sample.stderr?.trim()
      ? 0 : undefined;
  const ids = sample.stdout.trim().split(/\r?\n/);
  if (ids.every((s) => /^[1-9]\d{0,8}$/.test(s))) return new Set(ids).size;
}

// No unconditional delay or retry of detach. An unavailable observation
// cannot prove a release. The one normal detach must still succeed.
export async function observeVolumeRelease(
  mount, mark, { users = openVolumeUsers, now = () => performance.now(), sleep = pause } = {},
) {
  const start = now();
  const remaining = () => Math.floor(2000 - (now() - start));
  let initial;
  let last;
  let samples = 0;
  while (remaining() > 0) {
    try {
      last = users(mount, Math.max(1, remaining()));
    } catch {
      last = undefined;
    }
    if (!samples++) initial = last;
    if (!last || remaining() <= 0) break;
    await sleep(Math.min(75, remaining()));
  }
  mark('files first=' + (initial ?? 'na') + ' last=' + (last ?? 'na') +
    ' samples=' + samples + ' ms=' + Math.round(now() - start));
}

// The installed control is signature-checked by verify-previous-documents.sh.
// Each new volume is a distinct executable path. Verify that exact bundle,
// including nested Electron helpers, before starting the old app from it.
// This reads bundle data, so report the cost separately from app startup.
export async function verifyMountedControl(mount, run = execFileSync) {
  const bundle = join(mount, 'SporTagLytics.app');
  if (await realpath(bundle) !== bundle) throw Error('Unexpected bundle path');
  run('/usr/bin/codesign', ['--verify', '--strict', '--deep', bundle], {
    stdio: 'pipe',
  });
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
  const verify = operations.verify ?? verifyMountedControl;
  const installed = join(root, 'release-031/baseline');
  const known = new Map();
  const compare = operations.compare ?? compareStartupFiles;
  const detach = operations.detach ?? ((mount) => {
    try {
      execFileSync('/usr/bin/hdiutil', ['detach', mount], { stdio: 'pipe' });
    } catch (error) {
      // execFileSync reports a numeric exit status for a busy volume.
      if (/resource busy|device busy/i.test(String(error.stderr)))
        throw Object.assign(Error('Volume busy'), { code: 'EBUSY' });
      throw error;
    }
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
        await compare(installed, mount, measure, known);
        await measure('signature', () => verify(mount));
        await measure('launch', () => launch(mount));
        await observeVolumeRelease(mount, (line) => mark('CLOCK ' + step + ' ' + line), operations);
      } finally {
        await cleanupSignedDmg(
          { mount, attached, attachAttempted: true },
          {
            detach: (path) => measure('detach', () => detach(path)),
            removeMount: (path) => measure('rmdir', () => remove(path)),
          },
        ).catch((error) => {
          // Also sample executable mappings on failure. No force or retry.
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
