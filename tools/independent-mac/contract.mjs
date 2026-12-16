import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export const repository = 'Kou-ISK/sportaglytics';
export const version = '0.41.4';
export const tag = 'v' + version;
export const candidate = tag + '-rc.1';
export const head = '200429c107e39a249736262a488ff04c46eb4181';
export const tree = '6db85935f471373f60335e593262154772739db9';
export const workflowHash =
  'c96c46c7e3054c2334bb2d6bb49d57c9e99a15f35c00aa788b222235d105b8cb';
export const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const architectures = ['arm64', 'x64'];
export const dmg = (arch) => 'SporTagLytics-' + version + '-' + arch + '.dmg';
export const media = 'media-tools-sources-' + version + '-macos.tar.gz';
export const nativePattern =
  /^native-playback-sources-0\.41\.4-darwin-arm64-[a-f0-9]{16}\.tar\.gz$/;
export const refs = [
  'refs/heads/main',
  'refs/tags/' + candidate,
  'refs/tags/' + tag,
];

export function checkRefs(output, releases) {
  const map = new Map();
  for (const line of output.trim().split('\n')) {
    const [sha, name, ...extra] = line.split('\t');
    assert.ok(
      !extra.length && refs.includes(name) && !map.has(name),
      'Unexpected remote ref',
    );
    map.set(name, sha);
  }
  for (const ref of refs) assert.equal(map.get(ref), head, ref);
  assert.ok(
    !releases.includes(tag),
    'Existing release, including drafts when authenticated',
  );
}

// Reuse the real shell bodies only from the immutable reviewed workflow.
export const sourceSteps = [
  'Install dependencies',
  'Security audit',
  'Quality gates',
  'Build Storybook',
  'Build React app',
  'Build Electron TypeScript',
  'Bundle and verify preload',
  'Build verified media tools',
  'Build and verify Apple playback runtime',
  'Run Electron E2E',
];
export const sourcePackages = [
  'Package macOS corresponding media sources',
  'Package native playback corresponding sources',
];
export function pinnedSteps(text) {
  assert.equal(hash(text), workflowHash, 'Workflow changed');
  const steps = new Map();
  for (const section of text.split(/^      - name: /m).slice(1)) {
    const [name, ...lines] = section.split('\n');
    const index = lines.findIndex((line) => line.startsWith('        run: '));
    if (index < 0) continue;
    const cmd = lines[index].slice(13);
    steps.set(
      name,
      cmd === '|'
        ? lines
            .slice(index + 1)
            .map((line) => line.slice(10))
            .join('\n')
            .trimEnd()
        : cmd,
    );
  }
  for (const name of [...sourceSteps, ...sourcePackages]) {
    assert.ok(steps.get(name) && !steps.get(name).includes('${{'), name);
  }
  return steps;
}

export const plan = [
  'finder-before',
  ...sourceSteps,
  'unsigned-control',
  'sign-x64',
  'sign-arm64',
  'verify-arm64',
  'verify-x64',
  'signed-arm64-e2e',
  'upgrade-027',
  'upgrade-031',
  'finder-after',
  ...sourcePackages,
  'release-notes',
  'render-cask',
];
export function isolation({
  platform,
  arch,
  model,
  user,
  uid,
  consoleUid,
  groups,
  home,
  actualHome,
}) {
  assert.equal(platform, 'darwin');
  assert.equal(arch, 'arm64');
  assert.match(model, /^VirtualMac\d+,\d+$/);
  assert.ok(
    uid >= 501 && uid === consoleUid && !groups.includes('admin'),
    'Dedicated non-admin console account required',
  );
  assert.equal(home, '/Users/' + user);
  assert.equal(actualHome, home);
}
export function adapt(text, shell) {
  const from = shell
    ? 'test "${RUNNER_ENVIRONMENT:?}" = github-hosted'
    : "assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted');";
  const to = shell
    ? 'node "$RUNNER_TEMP/adapter/guard.mjs"'
    : "await import('./guard.mjs');";
  assert.equal(text.split(from).length, 2, 'Unexpected runner contract');
  const result = text
    .replace(from, to)
    .replace(
      'node scripts/e2e-synthetic-first-run.mjs --release-upgrade',
      'node "$RUNNER_TEMP/adapter/e2e-synthetic-first-run.mjs" --release-upgrade',
    )
    .replaceAll(
      'node scripts/e2e-previous-release-documents.mjs',
      'node "$RUNNER_TEMP/adapter/e2e-previous-release-documents.mjs"',
    );
  assert.ok(!result.includes('github-hosted'));
  return result;
}

const digest = /^[a-f0-9]{64}$/;
export const evidenceFiles = [
  'release-capture-inputs/camera.y4m',
  'release-capture-inputs/microphone.wav',
  'release-capture-inputs/network.mp4',
  'release-unsigned/control.zip',
  'release-upgrade/SporTagLytics-0.27.0-arm64.dmg',
  'release-031/SporTagLytics-0.31.0-arm64.dmg',
  'source/.cache/media-tools/darwin-arm64/ffmpeg',
  'source/.cache/media-tools/darwin-arm64/ffprobe',
];
export function summary({ runId, toolCommit, gates, reports, assets, inputs }) {
  assert.match(
    runId,
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
  );
  assert.match(toolCommit, /^[0-9a-f]{40}$/);
  assert.deepEqual(gates, plan);
  const native = Object.keys(assets).find((name) => nativePattern.test(name));
  assert.ok(native);
  assert.deepEqual(
    Object.keys(assets).sort(),
    [...architectures.map(dmg), media, native].sort(),
  );
  assert.deepEqual(
    Object.keys(inputs).sort(),
    evidenceFiles.map((name) => name.split('/').at(-1)).sort(),
  );
  for (const value of [...Object.values(inputs), ...Object.values(assets)])
    assert.match(value, digest);
  for (const [file, digest] of Object.entries(baselines))
    assert.equal(inputs[file], digest);
  const macos = architectures.map((arch) => {
    const report = reports[arch];
    assert.ok(
      report.schemaVersion === 1 &&
        report.arch === arch &&
        report.head === head &&
        report.version === version,
    );
    assert.ok(
      report.notarized === true &&
        report.stapled === true &&
        report.gatekeeperAccepted === true,
    );
    assert.ok(report.payload?.arch === arch && report.payload.passed === true);
    assert.ok(
      Number.isSafeInteger(report.developerIdNativeFiles) &&
        report.developerIdNativeFiles >= 3,
    );
    assert.match(report.appTreeSha256, digest);
    assert.equal(report.dmgSha256, assets[dmg(arch)]);
    const { appTreeSha256, developerIdNativeFiles, dmgSha256 } = report;
    return {
      arch,
      dmgSha256,
      appTreeSha256,
      developerIdNativeFiles,
      notarized: true,
      stapled: true,
      gatekeeperAccepted: true,
      payloadCompared: true,
    };
  });
  return {
    schemaVersion: 2,
    version,
    sourceCommit: head,
    sourceTree: tree,
    candidate,
    independentRun: {
      id: runId,
      toolCommit,
      workflowSha256: workflowHash,
      gates,
    },
    evidenceScope:
      'Independent macOS run. Signed runtime tests on arm64 only. No Actions run or third-party attestation.',
    assets,
    macos,
    inputs,
  };
}

export const baselines = {
  'SporTagLytics-0.27.0-arm64.dmg':
    '2c5fedd83a0b9866b9ddf591b2ca7793b14e544a0ad1ae5742ddc79108f14ba3',
  'SporTagLytics-0.31.0-arm64.dmg':
    'e6d78fb236b808e1b1063c7949b0d9dab3f83255da3c04a87a4cea3acd76a625',
};
export function approval(mode, args) {
  assert.ok(
    [
      'dry-run',
      'mac-unsigned',
      'verify',
      'publish',
      'tap',
      'readback',
    ].includes(mode),
  );
  assert.equal(
    args.length,
    mode === 'dry-run' ? 0 : ['verify', 'mac-unsigned'].includes(mode) ? 2 : 4,
  );
  if (mode === 'dry-run') return;
  assert.match(args[0], /^[a-f0-9]{40}$/);
  assert.equal(args[1], '--approve-' + mode);
  if (args.length === 4) {
    assert.match(
      args[2],
      /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/,
    );
    assert.match(args[3], /^[a-f0-9]{64}$/);
  }
}
