import { execFileSync } from 'node:child_process';
import { copyFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { sha256 } from './capture-fixtures.mjs';

function uniqueFile(files, path) {
  const matches = files.filter((file) => file.path === path);
  if (matches.length !== 1)
    throw Error('Missing or duplicate media verification record');
  return matches[0];
}

export function verifyMediaReceipts({
  before,
  final,
  tool,
  buildHash,
  installedHash,
}) {
  const path = 'media-tools/' + tool;
  const original = uniqueFile(before.native, path);
  const signed = uniqueFile(final.payload.native, path);
  const verified = uniqueFile(final.native, 'Contents/Resources/' + path);
  if (
    !before.passed ||
    before.arch !== 'arm64' ||
    !/^[0-9a-f]{64}$/.test(buildHash) ||
    original.sha256 !== buildHash ||
    original.preSigningSha256 !== buildHash ||
    signed.preSigningSha256 !== buildHash
  )
    throw Error('Staged media does not match the pre-signing build record');
  if (
    !/^[0-9a-f]{64}$/.test(installedHash) ||
    signed.sha256 !== installedHash ||
    verified.sha256 !== installedHash
  )
    throw Error('Staged media does not match the verified signed image');
}

// Compare every byte left after Apple's signature removal, on disposable copies only.
export async function compareMediaCode(build, installed, temporaryRoot) {
  const dir = await mkdtemp(join(temporaryRoot, 'compare-media-'));
  try {
    const copies = [join(dir, 'build'), join(dir, 'installed')];
    await copyFile(build, copies[0]);
    await copyFile(installed, copies[1]);
    for (const copy of copies)
      execFileSync('/usr/bin/codesign', ['--remove-signature', copy]);
    if ((await sha256(copies[0])) !== (await sha256(copies[1])))
      throw Error('Executable media bytes differ after signature removal');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const temp = process.env.RUNNER_TEMP;
  const report = async (name) =>
    JSON.parse(await readFile('dist/mac-verification/' + name, 'utf8'));
  const before = await report('before-signing-arm64.json');
  const final = await report('final-arm64.json');
  for (const tool of ['ffmpeg', 'ffprobe']) {
    const build = join('.cache/media-tools/darwin-arm64', tool);
    const installed = join(
      temp,
      'release-upgrade/replacement/SporTagLytics.app/Contents/Resources/media-tools',
      tool,
    );
    verifyMediaReceipts({
      before,
      final,
      tool,
      buildHash: await sha256(build),
      installedHash: await sha256(installed),
    });
    await compareMediaCode(build, installed, temp);
  }
}
