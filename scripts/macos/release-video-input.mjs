// Only synthetic, single-output lavfi fixtures are shared between two passes
// on the same release runner. Product exports, probes, decoder checks and
// capture are not routed through this helper.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  constants,
  copyFileSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { basename, isAbsolute, join } from 'node:path';

const digest = (data) => createHash('sha256').update(data).digest('hex');
function fileHash(path) {
  const stat = lstatSync(path);
  assert.ok(stat.isFile() && stat.size > 0 && stat.size < 256 * 1024 * 1024);
  return digest(readFileSync(path));
}

export function videoInputs({ mode, root, scenario, run = execFileSync }) {
  let sequence = 0;
  return (tool, args, options) => {
    if (!mode) return run(tool, args, options);
    assert.ok(
      (mode === 'create' || mode === 'reuse') && root && isAbsolute(root),
    );
    assert.match(scenario, /^e2e-[a-z0-9-]+\.mjs$/);
    const output = args.at(-1);
    assert.ok(isAbsolute(output) && /\.mp4$/i.test(output));
    assert.ok(args.includes('-i') && args.includes('h264_videotoolbox'));
    for (const [i, arg] of args.entries()) {
      if (arg === '-i')
        assert.ok(args[i - 2] === '-f' && args[i - 1] === 'lavfi');
    }
    const key = digest(
      JSON.stringify([
        scenario,
        sequence++,
        args.slice(0, -1),
        basename(output),
      ]),
    );
    const directory = join(root, 'release-video-inputs');
    const saved = join(directory, key + '.mp4');
    const manifest = join(directory, key + '.sha256');
    if (mode === 'create') {
      mkdirSync(directory, { recursive: true });
      assert.ok(lstatSync(directory).isDirectory());
      run(tool, args, options);
      const sha = fileHash(output);
      copyFileSync(output, saved, constants.COPYFILE_EXCL);
      assert.equal(fileHash(saved), sha);
      writeFileSync(manifest, sha, { flag: 'wx' });
      return;
    }
    assert.ok(lstatSync(directory).isDirectory());
    assert.ok(lstatSync(manifest).isFile() && lstatSync(manifest).size === 64);
    const sha = readFileSync(manifest, 'ascii');
    assert.equal(fileHash(saved), sha);
    copyFileSync(saved, output, constants.COPYFILE_EXCL);
    assert.equal(fileHash(output), sha);
  };
}

export const generateVideoInput = videoInputs({
  mode:
    process.platform === 'darwin'
      ? process.env.RELEASE_CAPTURE_INPUTS
      : undefined,
  root: process.env.RUNNER_TEMP,
  scenario: basename(process.argv[1] ?? ''),
});
