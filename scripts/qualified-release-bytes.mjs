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

// In Node 22.12 libuv on Windows, the fast path-based stat reads a
// LARGE_INTEGER volume serial, while the handle query returns a ULONG.
// Never truncate either identity. Compare full device IDs within each API,
// and the file index, link count, size and timestamps across both APIs.
function regular(stat) {
  check(
    stat.isFile() && stat.nlink === 1n && stat.size > 0n && stat.ino !== 0n,
    'regular file',
  );
}

export function verifyFileIdentity(before, opened, after, witness, platform) {
  for (const stat of [before, opened, after, witness]) {
    regular(stat);
    check(
      stat.ino === before.ino &&
        stat.size === before.size &&
        stat.mtimeNs === before.mtimeNs &&
        stat.ctimeNs === before.ctimeNs,
      'file changed',
    );
  }
  check(before.dev === after.dev, 'path device changed');
  check(opened.dev === witness.dev, 'handle device changed');
  if (platform !== 'win32')
    check(before.dev === opened.dev, 'file device changed');
}

// Only the first handle supplies bytes. Reopen by name on Windows to
// independently verify the volume and file index while it is still held.
async function inspect(path, destination) {
  const flags = constants.O_RDONLY | constants.O_NOFOLLOW;
  const exact = { bigint: true };
  const before = await lstat(path, exact);
  regular(before);
  const input = await open(path, flags);
  let out;
  try {
    const opened = await input.stat(exact);
    const verify = async () => {
      const probe =
        process.platform === 'win32' ? await open(path, flags) : null;
      try {
        verifyFileIdentity(
          before,
          opened,
          await lstat(path, exact),
          await (probe ?? input).stat(exact),
          process.platform,
        );
      } finally {
        await probe?.close();
      }
    };
    await verify();
    if (destination) out = await open(destination, 'wx', 0o600);
    const hash = createHash('sha256');
    let size = 0n;
    for await (const chunk of input.createReadStream({ autoClose: false })) {
      size += BigInt(chunk.length);
      hash.update(chunk);
      if (out) await out.writeFile(chunk);
    }
    check(size === before.size, 'file size changed');
    await verify();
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
async function buildReceipt({
  dist,
  destination,
  context,
  macReports,
  windows,
}) {
  const id = identity(context, !destination);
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
  if (destination) await mkdir(destination, { mode: 0o700 });
  const hashes = {};
  for (const name of names) {
    hashes[name] = await inspect(
      join(dist, name),
      destination && join(destination, name),
    );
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
  return { receipt, hashes, names };
}

// No persistence or network access. Only valid for the current stable tag.
export async function publicationBytes(input) {
  const { receipt, hashes } = await buildReceipt({
    ...input,
    destination: undefined,
  });
  return { receiptDigest: digest(receipt), hashes };
}

export async function retainBytes(input) {
  const { destination } = input;
  check(
    typeof destination === 'string' && destination.length > 0,
    'destination',
  );
  const { receipt, names, hashes } = await buildReceipt(input);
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
