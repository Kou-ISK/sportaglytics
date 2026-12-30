// Offline byte handoff only. Never trust a digest or job status read from
// the package itself. No credentials, network, tag mutation or publishing.
import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { validateReleaseIdentity } from './macos/release-guard.mjs';
import { releaseVerificationSummary } from './release-verification-summary.mjs';

const receiptName = 'qualified-bytes.json';
const checksums = 'SHA256SUMS.txt';
const summaryName = 'release-verification.json';
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const check = (ok, label) => {
  if (!ok) throw Error('Candidate bytes: ' + label);
};
const json = (data) => JSON.stringify(data, null, 2) + '\n';

function identity(context, publish) {
  const { version, head, tree, runId, attempt, repository, candidateTag } =
    context;
  validateReleaseIdentity({ ...context, publish });
  check(repository === 'Kou-ISK/sportaglytics', 'repository');
  check(typeof tree === 'string' && /^[a-f0-9]{40}$/.test(tree), 'tree');
  for (const id of [runId, attempt]) {
    check(typeof id === 'string' && /^[1-9]\d*$/.test(id), 'run or attempt');
  }
  return { version, head, tree, runId, attempt, repository, candidateTag };
}

async function directory(path) {
  check((await lstat(path)).isDirectory(), 'directory');
  return readdir(path);
}

// Open only flat, allowlisted regular files in isolated local directories.
// Stream both the copy and hash from one descriptor, with exclusive creation.
async function inspect(path, destination) {
  const before = await lstat(path);
  check(
    before.isFile() && before.nlink === 1 && before.size > 0,
    'regular file',
  );
  const input = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  let out;
  try {
    const stat = await input.stat();
    check(stat.dev === before.dev && stat.ino === before.ino, 'file changed');
    if (destination) out = await open(destination, 'wx', 0o600);
    const hash = createHash('sha256');
    let size = 0;
    for await (const chunk of input.createReadStream({ autoClose: false })) {
      size += chunk.length;
      hash.update(chunk);
      if (out) await out.writeFile(chunk);
    }
    check(size === before.size, 'file size changed');
    return hash.digest('hex');
  } finally {
    await Promise.all([input.close(), out?.close()]);
  }
}

export function inventory(version, files) {
  const prefix = 'native-playback-sources-' + version + '-darwin-arm64-';
  const native = files.filter((name) => name.startsWith(prefix));
  check(
    native.length === 1 &&
      /^[a-f0-9]{16}[.]tar[.]gz$/.test(native[0].slice(prefix.length)),
    'native sources',
  );
  // Match the exact ordering and filenames of the existing shasum step.
  return [
    'SporTagLytics-' + version + '-arm64.dmg',
    'SporTagLytics-' + version + '-x64.dmg',
    'media-tools-sources-' + version + '-macos.tar.gz',
    summaryName,
    native[0],
    'SporTagLytics-Setup-' + version + '-x64.exe',
    'media-tools-sources-' + version + '-windows.tar.gz',
    checksums,
  ];
}

// Caller supplies reports from the existing verification steps, never from
// untrusted archives. A partial staging directory cannot validate as complete.
export async function retainBytes({
  dist,
  destination,
  context,
  macReports,
  windows,
}) {
  const id = identity(context, false);
  const names = inventory(id.version, await directory(dist));
  check(windows, 'Windows verification');
  const { nativeManifestSha256, nativeArchiveSha256 } = context;
  check(
    typeof nativeManifestSha256 === 'string' &&
      /^[a-f0-9]{64}$/.test(nativeManifestSha256) &&
      names[4].endsWith('-' + nativeManifestSha256.slice(0, 16) + '.tar.gz'),
    'native manifest',
  );
  const expected = releaseVerificationSummary({
    ...id,
    macReports,
    windows,
    assets: context.assets,
  });
  await mkdir(destination, { mode: 0o700 });
  const hashes = {};
  for (const name of names) {
    hashes[name] = await inspect(join(dist, name), join(destination, name));
    if (Object.hasOwn(expected.assets, name))
      check(hashes[name] === expected.assets[name], 'asset hash');
  }
  check(hashes[names[4]] === nativeArchiveSha256, 'native archive');
  check(hashes[summaryName] === digest(json(expected)), 'public summary');
  const lines = names
    .slice(0, -1)
    .map((name) => hashes[name] + '  ' + name + '\n')
    .join('');
  check(hashes[checksums] === digest(lines), 'checksums');
  const receipt = json({ schemaVersion: 1, ...id, hashes });
  for (const name of names)
    check(
      (await inspect(join(destination, name))) === hashes[name],
      'staged copy',
    );
  const file = await open(join(destination, receiptName), 'wx', 0o600);
  try {
    await file.writeFile(receipt);
  } finally {
    await file.close();
  }
  return digest(receipt);
}

// The receipt digest and identity must be pinned independently by the caller
// for one successful workflow attempt. This library does not authenticate CI.
export async function verifyBytes({
  directory: path,
  context,
  receiptDigest,
  inspectOnly = false,
}) {
  const id = identity(context, !inspectOnly);
  const files = await directory(path);
  const names = inventory(id.version, files);
  check(
    isDeepStrictEqual(files.sort(), [...names, receiptName].sort()),
    'file set',
  );
  const file = join(path, receiptName);
  check(
    (await lstat(file)).size < 8192 && (await inspect(file)) === receiptDigest,
    'receipt',
  );
  const hashes = {};
  for (const name of names) hashes[name] = await inspect(join(path, name));
  const canonical = json({ schemaVersion: 1, ...id, hashes });
  check(digest(canonical) === receiptDigest, 'byte or identity mismatch');
  return names;
}
