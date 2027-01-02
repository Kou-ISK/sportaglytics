import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { retainBytes } from './qualified-release-bytes.mjs';
import { releaseVerificationSummary } from './release-verification-summary.mjs';
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

export async function prepare(t) {
  const root = await mkdtemp(join(tmpdir(), 'retention-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dist = join(root, 'dist'),
    destination = join(root, 'stage');
  await mkdir(dist);
  const head = 'a'.repeat(40),
    tree = 'b'.repeat(40),
    version = '1.2.3';
  const names = [
    'SporTagLytics-1.2.3-arm64.dmg',
    'SporTagLytics-1.2.3-x64.dmg',
    'media-tools-sources-1.2.3-macos.tar.gz',
    'SporTagLytics-Setup-1.2.3-x64.exe',
    'media-tools-sources-1.2.3-windows.tar.gz',
  ];
  const native =
    'native-playback-sources-1.2.3-darwin-arm64-0123456789abcdef.tar.gz';
  const data = Object.fromEntries(
    [...names, native].map((name) => [name, Buffer.from(name.repeat(4000))]),
  );
  const assets = Object.fromEntries(
    names.map((name) => [name, digest(data[name])]),
  );
  const context = {
    repository: 'Kou-ISK/sportaglytics',
    version,
    head,
    tree,
    assets,
    nativeManifestSha256: '0123456789abcdef'.repeat(4),
    nativeArchiveSha256: digest(data[native]),
    runId: '123',
    attempt: '2',
    inputVersion: version,
    expectedHead: head,
    main: head,
    candidateHead: head,
    candidateRef: head,
    candidateTag: 'v1.2.3-rc.3',
    stableTag: null,
    event: 'workflow_dispatch',
    ref: 'refs/heads/main',
  };
  const windows = {
    version,
    sourceCommit: head,
    sourceTree: tree,
    installerSha256: assets[names[3]],
    installerSignatureStatus: 'Valid',
    pitchModelSha256: digest('model'),
    mediaManifestSha256: digest('manifest'),
  };
  const macReports = Object.fromEntries(
    ['arm64', 'x64'].map((arch, i) => [
      arch,
      {
        schemaVersion: 1,
        head,
        version,
        arch,
        dmgSha256: assets[names[i]],
        notarized: true,
        stapled: true,
        gatekeeperAccepted: true,
        developerIdNativeFiles: 8,
        payload: { passed: true, arch },
        appTreeSha256: digest(arch),
      },
    ]),
  );
  const summary = releaseVerificationSummary({
    ...context,
    macReports,
    windows,
  });
  data['release-verification.json'] = JSON.stringify(summary, null, 2) + '\n';
  const order = [
    ...names.slice(0, 3),
    'release-verification.json',
    native,
    ...names.slice(3),
  ];
  data['SHA256SUMS.txt'] = order
    .map((n) => digest(data[n]) + '  ' + n + '\n')
    .join('');
  data['diagnostic.txt'] = 'do not retain';
  for (const [name, bytes] of Object.entries(data))
    await writeFile(join(dist, name), bytes);
  return { dist, destination, context, windows, macReports, native, names };
}
export async function stage(t) {
  const input = await prepare(t);
  const receiptDigest = await retainBytes(input);
  return {
    directory: input.destination,
    receiptDigest,
    context: { ...input.context, stableTag: input.context.head },
  };
}
