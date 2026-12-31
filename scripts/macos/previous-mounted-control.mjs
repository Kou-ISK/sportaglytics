// Diagnostic only. The public baseline is pinned in fetch-pinned-upgrade-image.sh.
// Never treat its results as a release gate for a different binary.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdtemp, realpath } from 'node:fs/promises';
import { join } from 'node:path';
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
  const clean = operations.clean ?? cleanupSignedDmg;
  for (let trial = 1; trial <= 4; ++trial) {
    const step = 'previous-mounted-' + trial;
    mark('START ' + step);
    try {
      await check(image);
      const mount = await mkdtemp(join(root, 'public-control-'));
      let attached = false;
      try {
        await attach(mount);
        attached = true;
        await launch(mount);
      } finally {
        await clean({ mount, attached, attachAttempted: true });
      }
      await check(image);
      mark('PASS ' + step);
    } catch (error) {
      mark('FAIL ' + step);
      throw error;
    }
  }
}
