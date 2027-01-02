import './capture-quit.mjs';
import './media-scenario.mjs';
import './capture-focus.mjs';
import './document-lifecycle.mjs';
import { isStableScrumMenu } from '../scrum-menu-readiness.mjs';
import { findPlaylistCheckpoint } from '../macos/find-playlist-checkpoint.mjs';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdtemp,
  mkdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { scrumCheckpoint, scrumFailure } from '../macos/scrum-report-checkpoint.mjs';
import { scenarios } from '../e2e-scenarios.mjs';
import { basename, dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import {
  sourceBundleOptions,
  sourcesForTargets,
} from '../media-tools/source-bundle.mjs';
import { remoteReleaseRefs, validateReleaseIdentity } from '../macos/release-guard.mjs';
import { desktopReleaseNotes } from '../desktop-release-notes.mjs';
import { releaseVerificationSummary } from '../release-verification-summary.mjs';
import { cleanupSignedDmg, validateSignedDmgReport } from '../macos/signed-dmg-e2e.mjs';

test('signed DMG cleanup preserves a mounted volume on detach failure and removes its profile', async () => {
  const calls = [];
  const operations = {
    detach: async (path) => { calls.push(['detach', path]); throw Error('busy'); },
    removeMount: async (path) => { calls.push(['removeMount', path]); },
    removeProfile: async (path) => { calls.push(['removeProfile', path]); },
  };
  await assert.rejects(cleanupSignedDmg({ mount: '/test/mount', profile: '/test/profile', attached: true }, operations), /busy/);
  assert.deepEqual(calls, [['detach', '/test/mount'], ['removeProfile', '/test/profile']]);
});

test('failed attach attempts a scoped detach and does not hide a mount cleanup failure', async () => {
  const calls = [];
  const operations = {
    detach: async (path) => { calls.push(['detach', path]); throw Error('not mounted'); },
    removeMount: async (path) => { calls.push(['removeMount', path]); throw Error('still mounted'); },
    removeProfile: async (path) => { calls.push(['removeProfile', path]); },
  };
  await assert.rejects(cleanupSignedDmg({ mount: '/test/mount', profile: '/test/profile', attachAttempted: true }, operations), /still mounted/);
  assert.deepEqual(calls, [['detach', '/test/mount'], ['removeMount', '/test/mount'], ['removeProfile', '/test/profile']]);
});

test('signed DMG E2E rejects reports from another version, commit, image or incomplete verification', () => {
  const input = { head: 'a'.repeat(40), version: '1.2.3', sha256: 'b'.repeat(64) };
  const report = {
    schemaVersion: 1,
    head: input.head,
    version: input.version,
    arch: 'arm64',
    dmgSha256: input.sha256,
    notarized: true,
    stapled: true,
    gatekeeperAccepted: true,
    payload: { passed: true },
  };
  assert.doesNotThrow(() => validateSignedDmgReport(report, input));
  for (const change of [
    { head: 'c'.repeat(40) },
    { version: '1.2.4' },
    { arch: 'x64' },
    { dmgSha256: 'd'.repeat(64) },
    { notarized: false },
    { stapled: false },
    { gatekeeperAccepted: false },
    { payload: { passed: false } },
  ]) {
    assert.throws(() => validateSignedDmgReport({ ...report, ...change }, input));
  }
});

const summaryFixture = (includeWindows = false) => {
  const version = '1.2.3',
    head = 'a'.repeat(40),
    tree = 'b'.repeat(40);
  const assets = {
    'SporTagLytics-1.2.3-arm64.dmg': 'c'.repeat(64),
    'SporTagLytics-1.2.3-x64.dmg': 'd'.repeat(64),
    'media-tools-sources-1.2.3-macos.tar.gz': 'e'.repeat(64),
  };
  const macReports = Object.fromEntries(
    ['arm64', 'x64'].map((arch) => [
      arch,
      {
        schemaVersion: 1,
        head,
        version,
        arch,
        dmgSha256: assets[`SporTagLytics-${version}-${arch}.dmg`],
        appTreeSha256: 'f'.repeat(64),
        developerIdNativeFiles: 10,
        notarized: true,
        stapled: true,
        gatekeeperAccepted: true,
        payload: { arch, passed: true, privateDiagnostic: 'must not publish' },
        diagnosticPath: '/synthetic/runner/private-path',
      },
    ]),
  );
  const windows = includeWindows
    ? {
        version,
        sourceCommit: head,
        sourceTree: tree,
        installerSha256: '1'.repeat(64),
        installerSignatureStatus: 'NotSigned',
        mediaManifestSha256: '2'.repeat(64),
        pitchModelSha256: '3'.repeat(64),
        rawLog: 'must not publish',
      }
    : undefined;
  if (includeWindows) {
    assets['SporTagLytics-Setup-1.2.3-x64.exe'] = windows.installerSha256;
    assets['media-tools-sources-1.2.3-windows.tar.gz'] = '4'.repeat(64);
  }
  return {
    version,
    head,
    tree,
    runId: '12345',
    repository: 'fixture/project',
    macReports,
    windows,
    assets,
  };
};

test('release summary retains public identity while excluding raw diagnostics', () => {
  for (const includeWindows of [false, true]) {
    const input = summaryFixture(includeWindows);
    const summary = releaseVerificationSummary(input);
    assert.equal(summary.sourceCommit, input.head);
    assert.equal(
      summary.workflowRun,
      'https://github.com/fixture/project/actions/runs/12345',
    );
    assert.equal(summary.macos.length, 2);
    assert.equal(Boolean(summary.windows), includeWindows);
    if (includeWindows)
      assert.equal(summary.windows.installerSignatureStatus, 'NotSigned');
    assert.doesNotMatch(
      JSON.stringify(summary),
      /must not publish|private-path|rawLog/,
    );
    assert.match(summary.evidenceScope, /Not an independent attestation/);
  }
});

test('release summary rejects mismatched or incomplete macOS verification', () => {
  for (const change of [
    { head: '9'.repeat(40) },
    { arch: 'x64' },
    { version: '1.2.2' },
    { dmgSha256: '0'.repeat(64) },
    { notarized: false },
    { stapled: false },
    { gatekeeperAccepted: false },
    { payload: { passed: false } },
    { developerIdNativeFiles: 0 },
    { appTreeSha256: 'invalid' },
  ]) {
    const input = summaryFixture();
    Object.assign(input.macReports.arm64, change);
    assert.throws(() => releaseVerificationSummary(input));
  }
});

test('release summary rejects wrong Windows source, bytes or signature state', () => {
  for (const change of [
    { sourceCommit: '0'.repeat(40) },
    { sourceTree: '0'.repeat(40) },
    { version: '1.2.2' },
    { installerSha256: '0'.repeat(64) },
    { installerSignatureStatus: 'UnknownError' },
    { mediaManifestSha256: '' },
  ]) {
    const input = summaryFixture(true);
    Object.assign(input.windows, change);
    assert.throws(() => releaseVerificationSummary(input));
  }
});

test('release summary rejects extra, missing, unhashed assets and unsafe workflow identifiers', () => {
  for (const mutate of [
    (input) => {
      input.assets['private.txt'] = '5'.repeat(64);
    },
    (input) => {
      delete input.assets['media-tools-sources-1.2.3-macos.tar.gz'];
    },
    (input) => {
      input.assets['SporTagLytics-1.2.3-arm64.dmg'] = '';
    },
    (input) => {
      input.runId = '../foreign';
    },
    (input) => {
      input.repository = 'https://example.invalid';
    },
  ]) {
    const input = summaryFixture();
    mutate(input);
    assert.throws(() => releaseVerificationSummary(input));
  }
});

const python = process.platform === 'win32' ? 'python' : 'python3';
const archiveScript = resolve('scripts/media-tools/archive-sources.py');
const packageScript = resolve('scripts/package-media-sources.mjs');
const fresh = async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'sportaglytics-release-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
};

test('desktop release notes distinguish unsigned installers, valid signatures and Mac-only releases', () => {
  const mac = desktopReleaseNotes({ includeWindows: false });
  assert.match(mac, /DMG内のアプリは署名・公証済み/);
  assert.match(mac, /Windows installerはこのReleaseに含みません。/);
  assert.match(mac, /blob\/main\/CHANGELOG\.md/);
  assert.doesNotMatch(mac, /Windows installerは未署名|Windows x64/);
  for (const [status, expected, excluded] of [
    [
      'NotSigned',
      'Windows installerは未署名です。',
      'Authenticode署名を検証済み',
    ],
    [
      'Valid',
      'Windows installerのAuthenticode署名を検証済みです。',
      'installerは未署名',
    ],
  ]) {
    const notes = desktopReleaseNotes({
      includeWindows: true,
      installerSignatureStatus: status,
    });
    assert.ok(notes.includes(expected));
    assert.ok(!notes.includes(excluded));
    assert.match(notes, /インストール後の全E2Eと同梱物を検査済み/);
    assert.doesNotMatch(notes, /\d+\s*E2E|\uFFFD/);
    assert.match(notes, /Windows Nと実カメラは未検証/);
  }
});

test('desktop release notes include only the exact version section', () => {
  const changelog = [
    '## [Unreleased]',
    'Not shipped',
    '## [0.24.10]',
    'Different patch',
    '## [0.24.1] - 2026-12-07',
    '### 修正',
    '- ボタンの書体を再現',
    '## [0.24.0]',
    'Older release',
  ].join('\r\n');
  const notes = desktopReleaseNotes({
    includeWindows: false,
    version: '0.24.1',
    changelog,
  });
  assert.match(notes, /## v0\.24\.1 の変更/);
  assert.match(notes, /### 修正\r?\n- ボタンの書体を再現/);
  assert.doesNotMatch(notes, /Not shipped|Different patch|Older release|0\.17\.31/);
  for (const input of [changelog, '## [0.24.2]\n\n## [0.24.1]\nOlder release']) {
    const fallback = desktopReleaseNotes({
      includeWindows: false,
      version: '0.24.2',
      changelog: input,
    });
    assert.match(fallback, /blob\/v0\.24\.2\/CHANGELOG\.md/);
    assert.doesNotMatch(fallback, /Not shipped|Older release|0\.17\.31/);
  }
});

test('desktop release notes reject absent or unverified Windows signature states', () => {
  for (const status of [
    undefined,
    null,
    '',
    'HashMismatch',
    'NotTrusted',
    'UnknownError',
    'NotSigned。',
  ])
    assert.throws(
      () =>
        desktopReleaseNotes({
          includeWindows: true,
          installerSignatureStatus: status,
        }),
      /Unsupported Windows installer signature status/,
    );
});

test('release notes CLI writes UTF-8 independently of the shell locale and needs no Windows evidence for Mac-only', async (t) => {
  const script = resolve('scripts/desktop-release-notes.mjs');
  for (const locale of ['C', 'en_US', 'en_US.UTF-8']) {
    for (const includeWindows of [false, true]) {
      const root = await fresh(t);
      if (includeWindows) {
        await mkdir(join(root, 'dist'));
        await writeFile(
          join(root, 'dist/windows-release.json'),
          JSON.stringify({ installerSignatureStatus: 'NotSigned' }),
        );
      }
      const result = spawnSync(process.execPath, [script], {
        cwd: root,
        env: {
          ...process.env,
          INCLUDE_WINDOWS: String(includeWindows),
          RELEASE_VERSION: '0.24.1',
          LC_ALL: locale,
          LANG: locale,
        },
        encoding: 'utf8',
      });
      assert.equal(result.status, 0, result.stderr);
      const bytes = await readFile(join(root, 'dist/release-notes.md'));
      const notes = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      assert.ok(
        notes.includes(
          includeWindows
            ? 'Windows installerは未署名です。Windows N'
            : 'Windows installerはこのReleaseに含みません。',
        ),
      );
      assert.match(notes, /v0\.24\.1 の変更/);
      assert.match(notes, /ボタンの書体名・文字サイズ/);
      assert.match(notes, /外部からは取得しません/);
      assert.doesNotMatch(notes, /0\.17\.31では|\uFFFD|\d+\s*E2E/);
      assert.ok(
        bytes.includes(
          Buffer.from('GGUFと自動検出用model packは別途必要です。', 'utf8'),
        ),
      );
    }
  }
});

test('release notes CLI fails before producing a publishable file when its evidence or selection is invalid', async (t) => {
  for (const [selection, evidence] of [
    ['true', undefined],
    ['true', { installerSignatureStatus: 'HashMismatch' }],
    ['true', {}],
    ['yes', { installerSignatureStatus: 'NotSigned' }],
  ]) {
    const root = await fresh(t);
    if (evidence !== undefined) {
      await mkdir(join(root, 'dist'));
      await writeFile(
        join(root, 'dist/windows-release.json'),
        JSON.stringify(evidence),
      );
    }
    const result = spawnSync(
      process.execPath,
      [resolve('scripts/desktop-release-notes.mjs')],
      {
        cwd: root,
        env: { ...process.env, INCLUDE_WINDOWS: selection },
        encoding: 'utf8',
      },
    );
    assert.notEqual(result.status, 0);
    await assert.rejects(
      readFile(join(root, 'dist/release-notes.md')),
      /ENOENT/,
    );
  }
});

test('Mac source selection excludes Windows-only dependencies and requires both Mac targets', () => {
  const selected = sourceBundleOptions([
    '--platform',
    'macos',
    '--require-builds',
  ]);
  assert.deepEqual(selected, {
    platform: 'macos',
    requireBuilds: true,
    targets: ['darwin-x64', 'darwin-arm64'],
  });
  assert.deepEqual(Object.keys(sourcesForTargets(selected.targets)).sort(), [
    'ffmpeg',
    'freetype',
    'harfbuzz',
  ]);
  assert.deepEqual(Object.keys(sourcesForTargets(['win32-x64'])).sort(), [
    'ffmpeg',
    'freetype',
    'harfbuzz',
    'zlib',
  ]);
  assert.equal(sourceBundleOptions([]).targets.length, 3);
  for (const args of [
    ['--platform'],
    ['--platform', 'linux'],
    ['--platform', 'macos', '--platform', 'all'],
    ['--typo'],
  ])
    assert.throws(() => sourceBundleOptions(args));
  assert.throws(() => sourcesForTargets(['darwin-typo']));
});

test('missing required build manifests stop before any source download', async (t) => {
  const root = await fresh(t);
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({ version: '1.2.3' }),
  );
  const result = spawnSync(
    process.execPath,
    [packageScript, '--platform', 'macos', '--require-builds'],
    { cwd: root, encoding: 'utf8' },
  );
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /darwin-x64.*build\.json/);
  await assert.rejects(
    readFile(join(root, 'dist/media-tools-sources-1.2.3-macos.tar.gz')),
    /ENOENT/,
  );
});

test('source archive is repeatable, portable, and cannot replace an existing artifact', async (t) => {
  const root = await fresh(t),
    staging = join(root, 'stage');
  await mkdir(join(staging, 'scripts'), { recursive: true });
  await writeFile(
    join(staging, 'manifest.json'),
    '{"targets":["darwin-arm64"]}\n',
  );
  await writeFile(join(staging, 'scripts/build.mjs'), '// public recipe\n');
  const first = join(root, 'first.tar.gz'),
    second = join(root, 'second.tar.gz');
  execFileSync(python, [archiveScript, staging, first]);
  execFileSync(python, [archiveScript, staging, second]);
  assert.deepEqual(await readFile(first), await readFile(second));
  const inspection = JSON.parse(
    execFileSync(
      python,
      [
        '-c',
        `import json,sys,tarfile
with tarfile.open(sys.argv[1]) as a:
 print(json.dumps([{'name':x.name,'mtime':x.mtime,'uid':x.uid,'gid':x.gid,'pax':x.pax_headers} for x in a]))`,
        first,
      ],
      { encoding: 'utf8' },
    ),
  );
  assert.deepEqual(
    inspection.map((x) => x.name),
    [
      'media-tools-sources',
      'media-tools-sources/manifest.json',
      'media-tools-sources/scripts',
      'media-tools-sources/scripts/build.mjs',
    ],
  );
  assert.ok(
    inspection.every(
      (x) =>
        x.mtime === 0 &&
        x.uid === 0 &&
        x.gid === 0 &&
        Object.keys(x.pax).length === 0,
    ),
  );
  await writeFile(join(staging, 'manifest.json'), 'changed');
  assert.notEqual(spawnSync(python, [archiveScript, staging, first]).status, 0);
  assert.deepEqual(await readFile(first), await readFile(second));
});

test('source archive rejects filesystem metadata and symlinks without publishing a partial file', async (t) => {
  const root = await fresh(t),
    staging = join(root, 'stage');
  await mkdir(staging);
  const output = join(root, 'invalid.tar.gz');
  await writeFile(join(staging, '._secret'), 'metadata');
  assert.notEqual(
    spawnSync(python, [archiveScript, staging, output]).status,
    0,
  );
  await assert.rejects(readFile(output), /ENOENT/);
  await rm(join(staging, '._secret'));
  // File symlinks require a Windows privilege; do not change it for unit tests.
  if (process.platform !== 'win32') {
    await symlink('../invalid.tar.gz', join(staging, 'link'));
    assert.notEqual(
      spawnSync(python, [archiveScript, staging, output]).status,
      0,
    );
    await assert.rejects(readFile(output), /ENOENT/);
  }
});

test('private candidate and publication require matching RC and exact reviewed main', () => {
  const sha = 'a'.repeat(40);
  const valid = {
    version: '0.17.5',
    inputVersion: '0.17.5',
    head: sha,
    expectedHead: sha,
    main: sha,
    candidateTag: 'v0.17.5-rc.1',
    candidateHead: sha,
    stableTag: null,
    publish: false,
    event: 'workflow_dispatch',
    ref: 'refs/heads/main',
  };
  assert.doesNotThrow(() => validateReleaseIdentity(valid));
  for (const change of [
    { inputVersion: '0.17.4' },
    { expectedHead: sha.slice(0, 8) },
    { main: 'b'.repeat(40) },
    { stableTag: sha },
    { candidateHead: undefined },
    { candidateTag: undefined },
    { candidateHead: 'c'.repeat(40) },
    { candidateTag: 'v0.17.5' },
    { candidateTag: 'v0.17.4-rc.1' },
    { candidateTag: 'v0.17.5-rc.01' },
    { candidateTag: 'v0.17.5-rc.1^{commit}' },
    { publish: 'true' },
    { publish: true },
    { head: 'd'.repeat(40) },
    { event: 'push' },
    { ref: 'refs/heads/develop' },
    { version: '0.17.5;echo injection' },
  ])
    assert.throws(() => validateReleaseIdentity({ ...valid, ...change }));
  const publish = { ...valid, publish: true, stableTag: sha };
  assert.doesNotThrow(() => validateReleaseIdentity(publish));
  assert.throws(() => validateReleaseIdentity({ ...publish, stableTag: 'c'.repeat(40) }));
  assert.throws(() => validateReleaseIdentity({ ...publish, candidateHead: 'c'.repeat(40) }));
  assert.throws(() => validateReleaseIdentity({ ...publish, candidateTag: undefined }));
});

const expectedWorkerPaths = [
  'build/electron/src/sportscodeWindow/archiveProfile.js',
  'build/electron/src/sportscodeWindow/authoringSnapshot.js',
  'build/electron/src/sportscodeWindow/binaryPropertyList.js',
  'build/electron/src/sportscodeWindow/inspection.js',
  'build/electron/src/sportscodeWindow/inspectionWorker.js',
  'build/electron/src/sportscodeWindow/nativeAppearance.js',
  'build/electron/src/sportscodeWindow/nativeArchive.js',
  'build/electron/src/sportscodeWindow/nativeBitmap.js',
  'build/electron/src/sportscodeWindow/nativeBitmapPng.js',
  'build/electron/src/sportscodeWindow/nativeDraft.js',
  'build/electron/src/sportscodeWindow/observedChart.js',
  'build/electron/src/sportscodeWindow/recordingProfile.js',
  'build/src/shared/codeWindowScript/literalRecordingProgram.js',
  'build/src/shared/codeWindowScript/nativeLinkEvidence.js',
  'build/src/shared/codeWindowScript/stateGroups.js',
  'build/src/shared/codeWindowScript/stateReferences.js',
  'build/src/shared/codeWindowScript/textProgram.js',
  'build/src/types/settings/nativeAppearance.js',
  'build/src/types/settings/nativeArchiveProfile.js',
  'build/src/types/settings/nativeBitmap.js',
  'build/src/types/settings/observedChart.js',
];
const workerNames = expectedWorkerPaths.map((path) => basename(path));

// Matching two static lists cannot detect a new transitive require(). Launch
// the real worker from only the configured unpacked files, outside the tree.
test('unpacked Sportscode worker opens the shortcut archive without checkout dependencies', { timeout: 15000 }, async (t) => {
  const { Worker } = await import('node:worker_threads');
  const { default: ts } = await import('typescript');
  const root = await fresh(t);
  const { asarUnpack } = JSON.parse(await readFile('electron-builder.json', 'utf8'));
  assert.deepEqual([...asarUnpack].sort(), expectedWorkerPaths);
  for (const path of asarUnpack) {
    const source = path.slice('build/'.length, -3) + '.ts';
    const { outputText } = ts.transpileModule(await readFile(source, 'utf8'), {
      fileName: source,
      compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
    });
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), outputText);
  }
  const bytes = Buffer.from(await readFile('electron/src/testing/native-shortcuts.synthetic.b64', 'utf8'), 'base64');
  const worker = new Worker(join(root, 'build/electron/src/sportscodeWindow/inspectionWorker.js'), {
    workerData: { bytes, draftName: 'Bindings' },
    resourceLimits: { maxOldGenerationSizeMb: 128 },
  });
  t.after(() => worker.terminate());
  const answer = await new Promise((resolve, reject) => {
    worker.once('error', reject);
    worker.once('message', resolve);
    worker.once('exit', () => reject(new Error('Native worker exited without a draft')));
  });
  assert.equal(answer.ok, true);
  assert.equal(answer.result.layout.buttons.length, 3);
  const profile = answer.result.layout.nativeDraft.archiveProfile;
  assert.equal(profile.outerVersion, 100000);
  assert.equal(profile.innerVersion, 100000);
  assert.ok(profile.shapes.some((shape) => shape.role === 'code'));
  assert.equal(answer.result.layout.buttons[0].nativeOrigin.shortcut.modifierFlags, 131072);
});

async function writeWorkerModules(root) {
  for (const path of expectedWorkerPaths) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), `// ${basename(path)}`);
  }
}

test('Mac payload rejects altered ASAR bytes, unexpected models and changed notices', async (t) => {
  const { createPackageWithOptions } = await import('@electron/asar');
  const { verifyMacPayload } = await import('../macos/payload.mjs');
  const root = await fresh(t);
  let index = 0;
  for (const scenario of [
    'altered-build',
    'gguf',
    'notice',
    'missing-native',
  ]) {
    const directory = join(root, String(index++));
    const project = join(directory, 'source'),
      staging = join(directory, 'asar'),
      app = join(directory, 'App.app');
    const resources = join(app, 'Contents/Resources');
    await mkdir(resources, { recursive: true });
    for (const name of [
      'package.json',
      'build/main.js',
      'build/pitch-vision/efficientdet-lite2.tflite',
      'build/electron/src/pitch-vision/efficientdet-lite2.tflite',
    ]) {
      const bytes =
        name === 'package.json'
          ? JSON.stringify({
              name: 'fixture',
              version: '1.2.3',
              main: 'build/main.js',
            })
          : 'fixture';
      for (const base of [project, staging]) {
        const { dirname } = await import('node:path');
        await mkdir(dirname(join(base, name)), { recursive: true });
        await writeFile(join(base, name), bytes);
      }
    }
    if (scenario === 'altered-build')
      await writeFile(join(staging, 'build/main.js'), 'changed');
    if (scenario === 'gguf')
      for (const base of [project, staging])
        await writeFile(join(base, 'build/private.gguf'), 'excluded fixture');
    if (scenario === 'notice') {
      await writeFile(join(project, 'LICENSE'), 'source notice');
      await writeFile(join(resources, 'LICENSE'), 'different notice');
    }
    await writeWorkerModules(project);
    await writeWorkerModules(staging);
    await createPackageWithOptions(staging, join(resources, 'app.asar'), {
      unpack: `{${workerNames.join(',')}}`,
    });
    await assert.rejects(
      // Shared payload checks use the Intel fixture; arm64 additionally requires native resources.
      verifyMacPayload({
        project,
        app,
        arch: scenario === 'missing-native' ? 'arm64' : 'x64',
      }),
      scenario === 'missing-native'
        ? /Native standard package resource set/
        : scenario === 'altered-build'
          ? /byte mismatch: build\/main.js/
          : scenario === 'gguf'
            ? /models found/
            : /byte mismatch: LICENSE/,
    );
  }
});

test('Mac payload permits only the exact source-matched Sportscode worker modules unpacked', async (t) => {
  const { createPackageWithOptions } = await import('@electron/asar');
  const { verifyMacPayload } = await import('../macos/payload.mjs');
  const root = await fresh(t);
  const workerDir = 'build/electron/src/sportscodeWindow';
  const configured = JSON.parse(
    await readFile('electron-builder.json', 'utf8'),
  ).asarUnpack;
  assert.deepEqual([...configured].sort(), expectedWorkerPaths);
  for (const scenario of ['expected', 'extra-declared', 'extra-loose', 'altered', 'missing', 'all-omitted']) {
    const directory = join(root, scenario);
    const project = join(directory, 'source');
    const staging = join(directory, 'stage');
    const app = join(directory, 'App.app');
    const resources = join(app, 'Contents/Resources');
    const archive = join(resources, 'app.asar');
    await mkdir(resources, { recursive: true });
    for (const dir of [project, staging]) {
      await mkdir(join(dir, workerDir), { recursive: true });
      await writeFile(join(dir, 'package.json'), '{"name":"fixture","version":"1.0.0"}');
      if (dir === project || scenario !== 'all-omitted')
        await writeWorkerModules(dir);
      if (scenario === 'extra-declared')
        await writeFile(join(dir, workerDir, 'other.js'), '// excluded');
      // Match the pinned model inventory to reach the later license gate.
      for (const prefix of ['build/pitch-vision', 'build/electron/src/pitch-vision']) {
        await mkdir(join(dir, prefix), { recursive: true });
        await writeFile(join(dir, prefix, 'efficientdet-lite2.tflite'), 'fixture');
      }
    }
    await createPackageWithOptions(staging, archive, {
      unpack: scenario === 'extra-declared'
        ? '*.js'
        : scenario === 'missing'
          ? `{${workerNames.filter((name) => name !== 'textProgram.js').join(',')}}`
          : `{${workerNames.join(',')}}`,
    });
    const sidecar = join(resources, 'app.asar.unpacked', workerDir);
    if (scenario === 'extra-loose') await writeFile(join(sidecar, 'other.js'), '// excluded');
    if (scenario === 'altered')
      await writeFile(join(sidecar, 'inspection.js'), '// changed');
    await writeFile(join(project, 'LICENSE'), 'expected license');
    await writeFile(join(resources, 'LICENSE'), 'intentionally different license');
    await assert.rejects(
      verifyMacPayload({ project, app, arch: 'x64' }),
      scenario === 'expected'
        ? /byte mismatch: LICENSE/
        : scenario === 'altered'
          ? /ASAR size|byte mismatch/
          : /Unexpected ASAR unpacked resource set/,
    );
  }
});

test('summary CLI hashes actual candidate bytes and refuses to overwrite its evidence', async (t) => {
  const root = await fresh(t);
  const git = (...args) =>
    execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  git('init', '--quiet');
  git(
    '-c',
    'user.name=Synthetic Test',
    '-c',
    'user.email=synthetic@example.invalid',
    'commit',
    '--allow-empty',
    '-m',
    'fixture',
    '--quiet',
  );
  const input = summaryFixture();
  input.head = git('rev-parse', 'HEAD');
  await mkdir(join(root, 'dist/mac-verification'), { recursive: true });
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({ version: input.version }),
  );
  for (const name of Object.keys(input.assets)) {
    const bytes = Buffer.from(`synthetic release asset: ${name}`);
    input.assets[name] = createHash('sha256').update(bytes).digest('hex');
    await writeFile(join(root, 'dist', name), bytes);
  }
  for (const arch of ['arm64', 'x64']) {
    Object.assign(input.macReports[arch], {
      head: input.head,
      dmgSha256: input.assets[`SporTagLytics-${input.version}-${arch}.dmg`],
    });
    await writeFile(
      join(root, 'dist/mac-verification', `final-${arch}.json`),
      JSON.stringify(input.macReports[arch]),
    );
  }
  const run = () =>
    spawnSync(
      process.execPath,
      [resolve('scripts/release-verification-summary.mjs')],
      {
        cwd: root,
        encoding: 'utf8',
        env: {
          ...process.env,
          INCLUDE_WINDOWS: 'false',
          EXPECTED_SHA: input.head,
          GITHUB_SHA: input.head,
          GITHUB_RUN_ID: input.runId,
          GITHUB_REPOSITORY: input.repository,
        },
      },
    );
  const first = run();
  assert.equal(first.status, 0, first.stderr);
  const path = join(root, 'dist/release-verification.json');
  const bytes = await readFile(path);
  assert.deepEqual(JSON.parse(bytes).assets, input.assets);
  assert.equal(JSON.parse(bytes).sourceTree, git('rev-parse', 'HEAD^{tree}'));
  assert.notEqual(run().status, 0);
  assert.deepEqual(await readFile(path), bytes);
  await rm(path);
  await writeFile(
    join(root, 'dist/SporTagLytics-1.2.3-arm64.dmg'),
    'modified candidate',
  );
  assert.notEqual(run().status, 0);
  await assert.rejects(readFile(path), /ENOENT/);
});

test('release dispatch keeps private binaries on the runner and retains the checked publication path', async () => {
  const workflow = (await readFile(new URL('../../.github/workflows/release.yml', import.meta.url), 'utf8')).replaceAll('\r\n', '\n');
  const steps = workflow.split(/^      - name: /m).slice(1);
  const step = (name) => {
    const matches = steps.filter(s => s.startsWith(name + '\n'));
    assert.equal(matches.length, 1, name);
    return matches[0];
  };
  assert.match(workflow, /on:\n  workflow_dispatch:\n/);
  assert.doesNotMatch(workflow, /^  (push|pull_request|pull_request_target|workflow_call):/m);
  assert.match(workflow, /publish:[\s\S]*?default: false/);
  assert.match(workflow, /windows:\n    if: github.ref == 'refs\/heads\/main' && inputs.publish && inputs.include_windows/);
  assert.match(step('Reject a Windows artifact in a private diagnostic'), /if: inputs.include_windows && !inputs.publish\n        run: exit 1/);
  assert.match(step('Checkout exact workflow commit'), /ref: \$\{\{ github.sha \}\}/);
  assert.equal(steps.filter(s => s.includes('actions/upload-artifact')).length, 1);
  for (const name of ['Preserve verified candidate and evidence', 'Recheck identity before publication',
    'Create new verified desktop release', 'Checkout Homebrew Tap using its existing token', 'Update Homebrew Tap after publication'])
    assert.match(step(name), /\n        if: inputs.publish\n/);
  assert.doesNotMatch(workflow, /handoff|allow_public_artifacts|qualified_run|qualification-cli|--draft/);
  const windows = await readFile(new URL('../../.github/workflows/windows.yml', import.meta.url), 'utf8');
  const installer = 'name: windows-x64-installer-${{ github.run_id }}-${{ github.run_attempt }}';
  assert.ok(windows.includes(installer));
  assert.ok(step('Download Windows candidate from this run').includes(installer));
  const dual = ['Bind the eight desktop assets to this publication attempt',
    'Confirm the same desktop bytes before upload to Releases',
    'Verify published downloads before updating the Tap'];
  for (const name of dual)
    assert.match(step(name), /if: inputs.publish && inputs.include_windows\n/);
  const order = [dual[0], 'Preserve verified candidate and evidence', 'Recheck identity before publication', dual[1], 'Create new verified desktop release', dual[2], 'Checkout Homebrew Tap using its existing token'].map(name => steps.indexOf(step(name)));
  assert.deepEqual(order, [...order].sort((a,b) => a-b));
  const sequence = ['Recheck reviewed main and candidate before signing','Package signed and notarized macOS DMGs',
    'Verify actual apps inside the final DMGs','Exercise the signed arm64 DMG','Upgrade from the pinned public 0.27.0 image on the same runner',
    'Verify Finder defaults after the isolated upgrade','Preserve verified candidate and evidence','Recheck identity before publication','Create new verified desktop release'];
  const indexes = sequence.map(name => steps.indexOf(step(name)));
  assert.deepEqual(indexes, [...indexes].sort((a,b) => a-b));
  assert.match(step(sequence[0]), /node scripts\/macos\/release-guard.mjs/);
  assert.match(step(sequence[3]), /RELEASE_CAPTURE_INPUTS: reuse/);
  assert.match(step(sequence[4]), /isolated-upgrade\.sh 3>&1/);
  assert.match(step(sequence[4]), /id: upgrade/);
  assert.match(step(sequence[5]), /steps.upgrade.outcome == 'success' \|\| steps.upgrade.outcome == 'failure'/);
  assert.match(step(sequence[5]), /cmp -s/);
  const previous = step('Reopen public 0.31.0 timeline sets and manual keys in the signed replacement');
  assert.ok(steps.indexOf(previous) > indexes[4] && steps.indexOf(previous) < indexes[5]);
  assert.match(previous, /verify-previous-documents\.sh 3>&1/);
  assert.doesNotMatch(previous, /continue-on-error|if:/);
  const baseline = (await readFile(new URL('../macos/verify-previous-documents.sh', import.meta.url), 'utf8')).replaceAll('\r\n', '\n');
  for (const [phase, command] of [
    ['previous-signature', 'codesign --verify --strict --deep "$app"'],
    ['previous-stapled-ticket', 'xcrun stapler validate "$app"'],
    ['previous-gatekeeper', 'spctl --assess --type execute "$app"'],
  ]) assert.ok(baseline.includes(`echo 'STEP ${phase}' >&3\n${command}\n`), phase);

  assert.match(step(sequence[7]), /shasum -a 256 -c SHA256SUMS.txt/);
});

test('real signed DMG CLI opts in to public phases while rejecting an invalid run', async (t) => {
  const root = await fresh(t);
  const cli = fileURLToPath(new URL('../macos/signed-dmg-e2e.mjs', import.meta.url));
  for (const flags of [[], ['--report-signed-phases']]) {
    const result = spawnSync(process.execPath, [cli, ...flags], {
      cwd: root,
      env: { ...process.env, RELEASE_VERSION: 'invalid' },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe', 'pipe'],
    });
    assert.ifError(result.error);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /requires a native arm64 macOS runner|Invalid release version/);
    assert.equal(result.output[3], flags.length ? 'START signed-image-identity\n' : '');
  }
});

test('Find handoff identifies a trusted click independently of the delayed receiver', () => {
  for (const detail of [
    'focus click=unknown load=unknown delay_ms=unknown',
    'route click=no load=armed delay_ms=unknown',
    'route click=unfocused load=delaying delay_ms=unknown',
    'route click=yes load=loading delay_ms=1500',
    'delivery click=yes load=committed delay_ms=1528',
  ]) {
    assert.equal(findPlaylistCheckpoint('FAIL find-playlist ' + detail), 'find-playlist ' + detail);
  }
  for (const detail of [
    'private click=yes load=armed delay_ms=unknown',
    'route click=private load=committed delay_ms=1500',
    'route click=yes load=private delay_ms=1500',
    'route click=yes load=failed delay_ms=123456',
    'note click=yes load=committed delay_ms=1500 private',
  ]) {
    assert.equal(findPlaylistCheckpoint('FAIL find-playlist ' + detail), null);
  }
});

test('Scrum waits for the same open listbox and paper across frames, without awaiting stale animations', async () => {
  function fixture(change = () => {}) {
    let frame = 0;
    const element = () => ({
      isConnected: true,
      getBoundingClientRect: () => ({ x: 1, y: 1, width: 200, height: 40 }),
      getAnimations: () => [],
    });
    const owner = {
      isConnected: true,
      getAttribute: key => ({ 'aria-controls': 'menu', 'aria-labelledby': 'field' })[key],
    };
    const paper = element();
    const list = {
      ...element(),
      id: 'menu',
      parentElement: paper,
      closest: () => null,
      getAttribute: key => ({ role: 'listbox', 'aria-labelledby': 'field' })[key],
      ownerDocument: {
        getElementById: () => list,
        querySelectorAll: () => [owner],
        defaultView: {
          getComputedStyle: () => ({ visibility: 'visible', opacity: '1', pointerEvents: 'auto' }),
          requestAnimationFrame: callback => {
            if (++frame === 2) change(list, paper, owner);
            callback(frame);
          },
        },
      },
    };
    return list;
  }
  const cancelled = { playState: 'idle', get finished() { throw Error('stale promise'); } };
  const ready = fixture();
  ready.parentElement.getAnimations = () => [cancelled];
  assert.equal(await isStableScrumMenu([ready], 'field'), true);
  assert.equal(await isStableScrumMenu([ready], 'other'), false);
  assert.equal(await isStableScrumMenu([], 'field'), false);
  assert.equal(await isStableScrumMenu([ready, fixture()], 'field'), false);
  for (const change of [
    list => { list.isConnected = false; },
    (list, paper) => { paper.isConnected = false; },
    (list, paper) => { list.parentElement = { ...paper }; },
    list => { list.ownerDocument.getElementById = () => ({ ...list }); },
    list => { list.ownerDocument.querySelectorAll = () => []; },
    list => { list.closest = () => ({}); },
    list => { list.getAnimations = () => [{ playState: 'paused' }]; },
    (list, paper) => { paper.getAnimations = () => [{ pending: true, playState: 'finished' }]; },
    (list, paper) => { paper.getAnimations = () => [cancelled, { playState: 'running' }]; },
    (list, paper) => { paper.getBoundingClientRect = () => ({ x: 2, y: 1, width: 200, height: 40 }); },
  ]) {
    assert.equal(await isStableScrumMenu([fixture(change)], 'field'), false);
  }
  const failure = new Error('unexpected observation error');
  const broken = fixture(list => { list.getAnimations = () => { throw failure; }; });
  await assert.rejects(isStableScrumMenu([broken], 'field'), error => error === failure);
});

test('Scrum diagnostics accept only a registered helper stage and bounded helper frame', () => {
  const file = new URL('../e2e-scrum-rate-report.mjs', import.meta.url);
  for (const location of [file.href, fileURLToPath(file)]) {
    const error = { stack: `private message\n    at choose (${location}:31:9)\n    at caller (private:78:2)` };
    assert.equal(scrumFailure('row-one', error), 'FAIL scrum-row-one line=31');
    assert.equal(scrumFailure('private', error), null);
  }
  for (const stack of ['private', '    at caller (private:78:2)', `    at choose (${file.href}:12345:2)`]) {
    assert.equal(scrumFailure('save', { stack }), 'FAIL scrum-save line=unknown');
  }
  assert.equal(scrumCheckpoint('FAIL scrum-save line=unknown'), 'scrum-save line=unknown');
  for (const detail of ['private line=9', 'save line=0', 'save line=12345', 'save line=8 private']) {
    assert.equal(scrumCheckpoint('FAIL scrum-' + detail), null);
  }
});

test('source and signed suites publish only their own registered scenario results and preserves child failures', {
  skip: process.platform === 'win32' && 'The signing workflow uses a macOS file descriptor',
}, async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'signed-suite-phases-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'scripts'));
  const media = new Set(['ux-review', 'legacy-external', 'live-capture', 'capture-reopen', 'label-mode-removal']);
  const failingScenarios = new Set(['export-menu', 'export-text-geometry', 'multi-clip-playback', 'label-mode-removal', 'ux-review', 'timeline-close', 'live-capture', 'capture-gaps', 'new-package-audio-sync', 'package-reopen', 'code-window-report']);
  await writeFile(join(root, 'scripts', 'e2e-link-editing.mjs'),
    "function stop() { throw Error('fixture-private-link'); }\nexport function run() { stop(); }");
  for (const fixture of ['front-timeline-matrix', 'playback-interactions', 'playlist-sorter'])
    await writeFile(join(root, 'scripts', 'e2e-' + fixture + '.mjs'),
      "export function run() { throw Error('fixture-private-text'); }");
  for (const scenario of scenarios) {
    assert.match(scenario, /^[a-z0-9-]+(?: --[a-z0-9-]+)*$/);
    const [script] = scenario.split(' ');
    await writeFile(join(root, 'scripts', 'e2e-' + script + '.mjs'), [
      "import { writeSync } from 'node:fs';",
      "console.log('fixture-private-output');",
      "try { writeSync(3, 'fixture-private-output'); } catch { /* no result descriptor */ }",
      ...(script === 'multi-clip-playback' ? [
        "import { run } from './e2e-playback-interactions.mjs';",
        "if (process.env.FIXTURE_FAILURE === '1') run();",
      ] : []),
      ...(script === 'ux-review' ? [
        "if (!process.argv.includes('--report-find-phases')) process.exit(2);",
        "writeSync(3, '\\nFAIL find-playlist route click=yes load=loading delay_ms=1501\\nFAIL find-playlist route click=yes load=private delay_ms=1501\\n');",
        "if (!process.argv.includes('--report-scrum-phases')) process.exit(2);",
        "writeSync(3, '\\nFAIL scrum-saved-clips line=128\\nFAIL scrum-private line=43\\nFAIL scrum-save line=7-private\\nFAIL scrum-save line=12345\\n');",
        "import { run } from './e2e-front-timeline-matrix.mjs';",
        "if (process.env.FIXTURE_FAILURE === '1') run();",
      ] : []),
      ...(script === 'capture-gaps' ? [
        "if (!process.argv.includes('--report-gap-phases')) process.exit(2);",
        "writeSync(3, '\\nSTART gap-natural open\\nSTART gap-short-audio bounds\\nSTART gap-drift private\\nSTART gap-private play\\n');",
      ] : []),
      ...(script === 'export-menu' ? [
        "import { run } from './e2e-playlist-sorter.mjs';",
        "if (process.env.FIXTURE_FAILURE === '1') run();",
      ] : []),
      ...(script === 'export-text-geometry' ? [
        "if (!process.argv.includes('--report-geometry')) process.exit(2);",
        "writeSync(3, '\\nprivate-input\\nprobe\\n');",
      ] : []),
      ...(script === 'label-mode-removal' ? [
        "import { run } from './e2e-link-editing.mjs';",
        "if (process.env.FIXTURE_FAILURE === '1') run();",
      ] : []),
      ...(script === 'code-window-report' ? [
        "if (process.env.FIXTURE_FAILURE === '1') throw Error('fixture-private-error');",
      ] : []),
      ...(script === 'package-reopen' ? ["writeSync(4, '42-private-output');"] : []),
      ...(script === 'timeline-close' ? [
        "if (!process.argv.includes('--report-close-phases')) process.exit(2);",
        "writeSync(3, '\\nSTART close-open\\nSTART close-private\\nTIMEOUT close-quit\\n');",
      ] : []),
      ...(script === 'live-capture' ? [
        "if (!process.argv.includes('--report-capture-phases')) process.exit(2);",
        "writeSync(3, '\\nSTART capture-clock\\nSTART capture-private-value\\nDETAIL capture-wait private\\nSTART capture-nonseek-waiting\\nDETAIL capture-pipeline empty=unknown reason=unknown audio_ms=12 video_ms=unknown pipeline_ms=92 frame_gap_ms=470 callback_ms=85 append_age_ms=2450 long_task_ms=51\\nDETAIL capture-wait ready=2 ahead_ms=0 available_ms=1234 dispatch_ms=19 operation=hidden since_ms=432 seek_start_age_ms=unknown seek_end_age_ms=unknown playing_after_ms=76 sample_age_ms=200 sample_ahead_ms=1200\\n');",
      ] : []),
      ...(script === 'new-package-audio-sync' ? [
        "if (!process.argv.includes('--report-upgrade-audio-phases')) process.exit(2);",
        "writeSync(3, '\\nSTART audio-play-progress\\nSTART audio-correction-write\\nDETAIL audio-correction angle=secondary ready=4 paused=no delta_ms=539\\nFAIL audio-correction-write\\nFAIL audio-private-value\\n');",
      ] : []),
      failingScenarios.has(script) ? 'process.exitCode = Number(process.env.FIXTURE_FAILURE);' : '',
      ...(media.has(script) ? [
        "if (!process.argv.includes('--report-media-steps')) process.exit(2);",
        "writeSync(3, '\\nMEDIA private-filename\\nMEDIA cleanup\\n');",
        "if (!process.exitCode) writeSync(3, 'MEDIA complete\\n');",
      ] : []),
    ].join('\n'));
  }
  const runner = fileURLToPath(new URL('../run-electron-e2e.mjs', import.meta.url));
  for (const [flag, label] of [['--report-signed-phases', 'scenario'], ['--report-source-phases', 'source-scenario']]) {
    for (const failure of [0, 1]) {
      const result = spawnSync(process.execPath, [runner, flag], {
        cwd: root, env: { ...process.env, FIXTURE_FAILURE: String(failure) },
        encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe', 'pipe'],
      });
      assert.equal(result.status, failure);
      assert.match(result.stdout, /fixture-private-output/);
      const expectedMedia = name => failure && failingScenarios.has(name)
        ? (['ux-review', 'label-mode-removal'].includes(name) ? ['nonzero'] : ['cleanup', 'nonzero'])
        : ['cleanup', 'complete'];
      const lines = result.output[3].trimEnd().split('\n').map(line =>
        line.replace(/ elapsed_ms=\d{1,6}$/, ''));
      assert.deepEqual(lines, scenarios.flatMap(name => [
        `START ${label} ${name}`,
        ...(media.has(name) ? expectedMedia(name).map(step => `STEP ${label} ${name} ${step}`) : []),
        ...(failure && name === 'multi-clip-playback' ? [`LAST ${label} multi-clip-playback line=5`, `LAST ${label} playback-interactions line=1`] : []),
        ...(failure && name === 'ux-review' ? [`LAST ${label} ux-review line=9`, `LAST ${label} front-timeline-matrix line=1`, `LAST ${label} find-playlist route click=yes load=loading delay_ms=1501`, `LAST ${label} scrum-saved-clips line=128`] : []),
        ...(failure && name === 'export-menu' ? [`LAST ${label} export-menu line=5`, `LAST ${label} playlist-sorter line=1`] : []),
        ...(failure && name === 'export-text-geometry' ? [`LAST ${label} export-text-geometry stage=probe`] : []),
        ...(failure && name === 'label-mode-removal' ? [`LAST ${label} label-mode-removal line=5`, `LAST ${label} link-editing line=1`, `LAST ${label} link-editing-caller line=2`] : []),
        ...(failure && name === 'code-window-report' ? [`LAST ${label} code-window-report line=4`] : []),
        ...(failure && name === 'capture-gaps' ? [`LAST ${label} gap-short-audio bounds`] : []),
        ...(failure && name === 'timeline-close' ? [`LAST ${label} START close-open`, `LAST ${label} TIMEOUT close-quit`] : []),
        ...(failure && name === 'live-capture' ? [`LAST ${label} capture-nonseek-waiting`, 'DETAIL capture-wait ready=2 ahead_ms=0 available_ms=1234 dispatch_ms=19 operation=hidden since_ms=432 seek_start_age_ms=unknown seek_end_age_ms=unknown playing_after_ms=76 sample_age_ms=200 sample_ahead_ms=1200', 'DETAIL capture-pipeline empty=unknown reason=unknown audio_ms=12 video_ms=unknown pipeline_ms=92 frame_gap_ms=470 callback_ms=85 append_age_ms=2450 long_task_ms=51'] : []),
        ...(failure && name === 'new-package-audio-sync' ? [`LAST ${label} audio-correction-write`,
          'DETAIL audio-correction angle=secondary ready=4 paused=no delta_ms=539'] : []),
        (failure && failingScenarios.has(name) ? 'FAIL' : 'PASS') + ` ${label} ${name}`,
      ]));
    }
  }
});

test('source release step isolates command output and stops at the first failing stage', {
  skip: process.platform === 'win32' && 'This release step runs in bash on macOS',
}, async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'source-release-phases-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const workflow = await readFile(new URL('../../.github/workflows/release.yml', import.meta.url), 'utf8');
  const block = workflow.split('      - name: Run Electron E2E\n')[1].split('      - name: ')[0];
  const command = block.split('        run: |\n')[1].trimEnd().replace(/^          /gm, '');
  const fixture = [
    'child() { echo fixture-private; echo fixture-private >&2; if [[ "$1" == "$FAIL_STAGE" ]]; then return 17; fi; }',
    'pnpm() { child "$2"; }',
    'node() { if [[ "$1" == scripts/run-electron-e2e.mjs ]]; then',
    '  [[ "$2" == --report-source-phases && "$RELEASE_CAPTURE_INPUTS" == create ]] || return 29',
    '  echo "START source-scenario synthetic-first-run" >&3',
    'fi; child "$1"; }',
  ].join('\n');
  const stages = [
    ['llama:prepare:mac', 'source-runtime'],
    ['scripts/prepare-test-model.mjs', 'source-test-model'],
    ['e2e:prepare', 'source-build'],
  ];
  for (const failure of [...stages.map(([cmd]) => cmd), 'scripts/run-electron-e2e.mjs', 'none']) {
    const result = spawnSync('bash', ['-e', '-c', fixture + '\n' + command], {
      cwd: root, encoding: 'utf8', env: { ...process.env, RUNNER_TEMP: root, FAIL_STAGE: failure },
    });
    assert.equal(result.status, failure === 'none' ? 0 : 17);
    assert.equal(result.stderr, '');
    const expected = [];
    for (const [cmd, phase] of stages) {
      expected.push('START ' + phase);
      if (cmd === failure) break;
      expected.push('PASS ' + phase);
    }
    if (expected.includes('PASS source-build')) expected.push('START source-scenario synthetic-first-run');
    assert.deepEqual(result.stdout.trimEnd().split('\n'), expected);
  }
});

test('signed workflow reports only fixed capture measurements and propagates the original exit code', {
  skip: process.platform === 'win32' && 'The signing workflow runs in bash on macOS',
}, async (t) => {
  const workflow = await readFile(new URL('../../.github/workflows/release.yml', import.meta.url), 'utf8');
  const block = workflow.split('      - name: Exercise the signed arm64 DMG')[1].split('      - name: ')[0];
  const command = block.split('        run: |\n')[1].trimEnd().replace(/^          /gm, '');
  const root = await mkdtemp(join(tmpdir(), 'signed-suite-redaction-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'scripts/macos'), { recursive: true });
  const allowed = 'Capture clock 25.000 s, video 25.001 s, non-seek waiting 1, emptied 0, same element/source true.';
  await writeFile(join(root, 'summary.txt'), [allowed, allowed + ' fixture-private-detail', 'another-private-line'].join('\n') + '\n');
  await writeFile(join(root, 'scripts/macos/signed-dmg-e2e.mjs'), [
    "import {writeSync} from 'node:fs';",
    "writeSync(3, 'START signed-app-launch\\n');",
    "console.error('private-diagnostic-output');",
    'process.exitCode = Number(process.env.FIXTURE_FAILURE);',
  ].join('\n'));
  for (const failure of [0, 17]) {
    const result = spawnSync('bash', ['-e', '-c', command], {
      cwd: root, encoding: 'utf8', env: { ...process.env, RUNNER_TEMP: '.', GITHUB_STEP_SUMMARY: 'summary.txt', FIXTURE_FAILURE: String(failure) },
    });
    assert.equal(result.status, failure, result.stderr);
    assert.equal(result.stdout, 'START signed-app-launch\n' + allowed + '\n');
    assert.equal(result.stderr, '');
    assert.match(await readFile(join(root, 'signed-suite.log'), 'utf8'), /private-diagnostic-output/);
  }
});

test('release capture comparisons reject different fixture bytes and duplicate creation', async () => {
  const { captureFixtures } = await import('../macos/capture-fixtures.mjs');
  const root = await mkdtemp(join(tmpdir(), 'release-fixtures-'));
  try {
    const directory = join(root, 'frozen');
    const file = join(root, 'synthetic');
    const options = { directory, files: [file], generate: () => writeFile(file, 'same') };
    await captureFixtures({ ...options, mode: 'create' });
    await assert.rejects(captureFixtures({ ...options, mode: 'create' }), /EEXIST/);
    await writeFile(file, 'changed at destination');
    await captureFixtures({ ...options, mode: 'reuse' });
    assert.equal(await readFile(file,'utf8'), 'same');
    await writeFile(join(directory, 'synthetic'), 'changed at source');
    await assert.rejects(captureFixtures({ ...options, mode: 'reuse' }), { name: 'AssertionError' });
    await assert.rejects(captureFixtures({ ...options, mode: 'external' }));
  } finally {
    await rm(root,{ recursive:true, force:true });
  }
});

test('remote release identity observes deletions and peels annotated tags', () => {
  const head = '1'.repeat(40), tag = '2'.repeat(40);
  const version = '0.30.0', candidate = 'v0.30.0-rc.1';
  const main = head + '\trefs/heads/main';
  const rc = tag + '\trefs/tags/' + candidate;
  const peeled = head + '\trefs/tags/' + candidate + '^{}';
  assert.deepEqual(remoteReleaseRefs(main, candidate, version), {main:head, candidateHead:null, stableTag:null});
  assert.deepEqual(remoteReleaseRefs([main,rc,peeled].join('\n'),candidate,version), {main:head,candidateHead:head,stableTag:null});
  assert.equal(remoteReleaseRefs(main+'\n'+tag+'\trefs/tags/v'+version,candidate,version).stableTag, tag);
  assert.throws(() => remoteReleaseRefs('invalid',candidate,version));
});

test('installed media must match both phases of the same verified tool', async () => {
  const { verifyMediaReceipts } =
    await import('../macos/verify-upgrade-media.mjs');
  const buildHash = 'a'.repeat(64),
    installedHash = 'b'.repeat(64);
  const path = 'media-tools/ffmpeg';
  const input = {
    tool: 'ffmpeg',
    buildHash,
    installedHash,
    before: {
      passed: true,
      arch: 'arm64',
      native: [{ path, sha256: buildHash, preSigningSha256: buildHash }],
    },
    final: {
      payload: {
        native: [{ path, sha256: installedHash, preSigningSha256: buildHash }],
      },
      native: [{ path: 'Contents/Resources/' + path, sha256: installedHash }],
    },
  };
  verifyMediaReceipts(input);
  for (const change of [
    (x) => {
      x.before.arch = 'x64';
    },
    (x) => {
      x.before.passed = false;
    },
    (x) => {
      x.buildHash = installedHash;
    },
    (x) => {
      x.installedHash = buildHash;
    },
    (x) => {
      x.before.native[0].sha256 = installedHash;
    },
    (x) => {
      x.final.payload.native[0].preSigningSha256 = installedHash;
    },
    (x) => {
      x.final.native[0].sha256 = buildHash;
    },
    (x) => {
      x.final.payload.native.length = 0;
    },
    (x) => {
      x.final.native.push(x.final.native[0]);
    },
    (x) => {
      x.tool = 'ffprobe';
    },
  ]) {
    const bad = structuredClone(input);
    change(bad);
    assert.throws(() => verifyMediaReceipts(bad));
  }
});

test(
  'Mac media comparison accepts a signature change and rejects different signed code',
  { skip: process.platform !== 'darwin' },
  async () => {
    const { compareMediaCode } =
      await import('../macos/verify-upgrade-media.mjs');
    const dir = await mkdtemp(join(tmpdir(), 'media-code-test-'));
    try {
      const build = join(dir, 'build'),
        installed = join(dir, 'installed');
      // The actual tools span enough code pages to change the signature allocation.
      const compile = (file, value) =>
        execFileSync('clang', ['-arch', 'arm64', '-x', 'c', '-', '-o', file], {
          input:
            'const volatile unsigned char data[4194304] = {' +
            value +
            '}; int main(void) { return data[0]; }',
        });
      compile(build, 0);
      await writeFile(installed, await readFile(build));
      const sign = (file, id, pageSize) =>
        execFileSync('/usr/bin/codesign', [
          '--force',
          '--sign',
          '-',
          '--identifier',
          id,
          '--pagesize',
          pageSize,
          file,
        ]);
      sign(build, 'test.build', '4096');
      sign(installed, 'test.installed', '16384');
      const original = await readFile(build),
        signed = await readFile(installed);
      assert.notDeepEqual(original, signed);
      await compareMediaCode(build, installed, dir);
      assert.deepEqual(await readFile(build), original);
      assert.deepEqual(await readFile(installed), signed);
      compile(installed, 1);
      sign(installed, 'test.installed', '16384');
      await assert.rejects(
        compareMediaCode(build, installed, dir),
        /Executable media bytes differ/,
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
);

test('synthetic audio pair reports the failed side without process diagnostics', async (t) => {
  const { generateAudioPair } = await import('../macos/audio-fixtures.mjs');
  const { fixtureH264Encoder } = await import('../e2e-platform.mjs');
  for (const [error, reason] of [
    [{ status: 9 }, 'exit-9'],
    [{ status: 187 }, 'exit-187'],
    [{ status: 187, stderr: '[h264_videotoolbox @ 0xa] Cannot prepare encoder: -1' }, 'exit-187-vt-prepare'],
    [{ status: 187, stderr: '[h264_videotoolbox @ 0xa] Cannot encode frame: -1' }, 'exit-187-vt-frame'],
    [{ status: 187, stderr: '[h264_videotoolbox @ 0xa] Error flushing frames: -1' }, 'exit-187-vt-flush'],
    [{ status: 187, stderr: '[other @ 0xa] Cannot encode frame: -1' }, 'exit-187'],
    [{ status: 187, stderr: '[h264_videotoolbox @ 0xa] Cannot encode frame: -1 private' }, 'exit-187'],
    [{ status: 9, stderr: '[h264_videotoolbox @ 0xa] Cannot encode frame: -1' }, 'exit-9'],
    [{ status: 187, stderr: '[h264_videotoolbox @ 0xa] private' }, 'exit-187'],
    [{ status: 187, stderr: 'private: cannot create compression session: -12915' }, 'exit-187'],
    [{ code: 'ETIMEDOUT', signal: 'SIGTERM' }, 'timeout'],
    [{ signal: 'SIGKILL' }, 'signal-SIGKILL'],
    [{ signal: 'private' }, 'signal-other'],
    [{ code: 'ENOSPC' }, 'no-space'],
    [{ stderr: 'private: No space left on device' }, 'no-space'],
    [{ code: 'private', status: 9000 }, 'other'],
  ]) {
    const dir = await fresh(t);
    const messages = [];
    const inputs = [];
    await assert.rejects(generateAudioPair(dir, line => messages.push(line), async args => {
      inputs.push(args);
      if (inputs.length === 2)
        throw Object.assign(Error('private'), { stderr: 'private', ...error });
      await writeFile(args.at(-1), 'primary');
    }), new RegExp('^Error: AUDIO secondary encode ' + reason + ' elapsed_ms=\\d{1,6}$'));
    assert.equal(messages.length, 2);
    assert.match(messages[0], /^AUDIO primary output pass elapsed_ms=\d{1,6}$/);
    assert.equal(messages.join('').includes('private'), false);
    assert.equal(inputs.length, 2);
    for (const args of inputs) {
      assert.equal(args[args.indexOf('-c:v') + 1], fixtureH264Encoder);
      assert.equal(args[args.indexOf('-t') + 1], '32');
    }
    const pcm = await readFile(join(dir, 'primary.mp4.pcm'));
    const delayed = await readFile(join(dir, 'secondary.mp4.pcm'));
    assert.equal(pcm.length, 16000 * 32 * 2);
    assert.deepEqual(delayed, Buffer.concat([Buffer.alloc(40000), pcm]));
  }
});

test('only a hosted Mac pull request may reuse inputs without the installed app', async () => {
  const { requireUpgradeRunner } = await import('../macos/audio-fixtures.mjs');
  const pr = { RUNNER_ENVIRONMENT: 'github-hosted', RUNNER_TEMP: 'temporary', GITHUB_EVENT_NAME: 'pull_request' };
  const dispatch = { ...pr, GITHUB_EVENT_NAME: 'workflow_dispatch' };
  assert.doesNotThrow(() => requireUpgradeRunner(pr, 'darwin'));
  assert.doesNotThrow(() => requireUpgradeRunner({ ...dispatch, E2E_APP_PATH: 'installed' }, 'darwin'));
  assert.throws(() => requireUpgradeRunner(dispatch, 'darwin'));
  assert.throws(() => requireUpgradeRunner(pr, 'linux'));
  assert.throws(() => requireUpgradeRunner({ ...pr, RUNNER_ENVIRONMENT: 'self-hosted' }, 'darwin'));
});

test('prepare the upgrade pair once, outside the later app profile, and pin both bytes', async (t) => {
  const { prepareUpgradeAudio, requireAudioPin, pairPin, verifyUpgradePair } =
    await import('../macos/audio-fixtures.mjs');
  for (const event of ['workflow_dispatch', 'pull_request']) {
    const root = await fresh(t);
    const output = join(root, 'output');
    const directory = join(root, 'upgrade-audio-pair');
    await writeFile(output, '');
    const env = { GITHUB_OUTPUT: output, RUNNER_TEMP: root, RUNNER_ENVIRONMENT: 'github-hosted',
      GITHUB_EVENT_NAME: event, GITHUB_REF: event === 'pull_request' ? 'refs/pull/1/merge' : 'refs/heads/main' };
    const generated = [];
    const prepare = (extra = {}, platform = 'darwin', arch = 'arm64') =>
      prepareUpgradeAudio({ ...env, ...extra }, platform, arch, () => {}, async args => {
        generated.push(basename(args.at(-1)));
        await writeFile(args.at(-1), basename(args.at(-1)));
      });
    for (const override of [
      { GITHUB_OUTPUT: '' }, { RUNNER_TEMP: '' }, { UPGRADE_AUDIO_SHA256: 'old' },
      { RUNNER_ENVIRONMENT: 'self-hosted' }, { GITHUB_EVENT_NAME: 'push' },
      { GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: 'refs/heads/topic' },
      { E2E_APP_PATH: 'unexpected' },
    ]) await assert.rejects(prepare(override));
    await assert.rejects(prepare({}, 'linux'));
    await assert.rejects(prepare({}, 'darwin', 'x64'));
    assert.deepEqual(generated, []);
    await prepare();
    const pin = await pairPin(directory);
    const record = await readFile(output, 'utf8');
    assert.equal(record, 'sha256=' + pin + '\n');
    assert.match(record, /^sha256=[a-f0-9]{64}:[a-f0-9]{64}\n$/);
    await assert.rejects(prepare());
    assert.deepEqual(generated, ['primary.mp4', 'secondary.mp4']);
    assert.equal(await readFile(output, 'utf8'), record);
    await mkdir(join(root, 'release-upgrade'));
    await verifyUpgradePair(directory, pin);
    for (const bad of [null, undefined, '', pin.toUpperCase(), pin.slice(1), pin + '\n', pin + '\nother=yes'])
      assert.throws(() => requireAudioPin(bad), /Invalid upgrade audio hashes/);
  }
});

test('failed initial VideoToolbox encode yields no hash or retry and no private stderr', async (t) => {
  const { prepareUpgradeAudio } = await import('../macos/audio-fixtures.mjs');
  const root = await fresh(t);
  const output = join(root, 'output');
  await writeFile(output, '');
  const messages = [];
  const env = { GITHUB_OUTPUT: output, RUNNER_TEMP: root, RUNNER_ENVIRONMENT: 'github-hosted',
    GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: 'refs/heads/main' };
  await assert.rejects(prepareUpgradeAudio(env, 'darwin', 'arm64', line => messages.push(line), () => {
    throw Object.assign(Error('private path'), { status: 187, stderr: Buffer.from(
      'private path\n[h264_videotoolbox @ 0x123abc] Cannot create compression session: -12915\nprivate text') });
  }), /^Error: AUDIO primary encode exit-187-vt-session-create elapsed_ms=\d{1,6}$/);
  assert.equal(messages.length, 1);
  assert.match(messages[0], /^AUDIO primary encode exit-187-vt-session-create elapsed_ms=\d{1,6}$/);
  assert.equal(await readFile(output, 'utf8'), '');
});

test('verified media precedes the one upgrade pin and only the isolated delay step consumes it', async () => {
  for (const file of ['release', 'macos-native-close']) {
    const workflow = (await readFile(new URL('../../.github/workflows/' + file + '.yml', import.meta.url), 'utf8')).replaceAll('\r\n', '\n');
    const steps = workflow.split(/^      - name: /m);
    const media = steps.findIndex(step => step.includes('run: pnpm run media:build'));
    const prep = steps.findIndex(step => step.includes('id: upgrade_audio\n'));
    const app = steps.findIndex(step => step.startsWith(file === 'release' ? 'Run Electron E2E' : 'Build application and preload'));
    assert.ok(media > 0 && prep === media + 1 && app > prep);
    assert.equal(workflow.match(/--prepare-upgrade/g)?.length, 1);
    assert.match(steps[prep], /run: node scripts\/macos\/audio-fixtures.mjs --prepare-upgrade 3>&1/);
    assert.doesNotMatch(steps[prep], /continue-on-error|if:|GITHUB_ENV/);
    const recipients = steps.filter(step => /UPGRADE_AUDIO_SHA256|steps\.upgrade_audio/.test(step));
    assert.equal(recipients.length, 1);
    const [consumer] = recipients;
    assert.ok(steps.indexOf(consumer) > app);
    assert.ok(consumer.includes('UPGRADE_AUDIO_SHA256: ${{ steps.upgrade_audio.outputs.sha256 }}'));
    if (file === 'release') {
      assert.match(consumer, /bash scripts\/macos\/isolated-upgrade.sh/);
      assert.ok(steps.indexOf(consumer) > steps.findIndex(step => step.startsWith('Exercise the signed arm64 DMG')));
    } else {
      assert.equal(consumer.match(/--verified-upgrade-audio/g)?.length, 3);
    }
  }
});

test('upgrade copies must match both original hashes on every launch', async (t) => {
  const { audioFiles, copyUpgradePair, pairPin, verifyUpgradePair } =
    await import('../macos/audio-fixtures.mjs');
  const source = await fresh(t);
  const [primary, secondary] = audioFiles(source);
  await writeFile(primary, 'one');
  await writeFile(secondary, 'two');
  const pin = await pairPin(source);
  for (let i = 0; i < 3; i++) {
    const root = await fresh(t);
    await copyUpgradePair(root, source, pin);
    assert.equal(await pairPin(root), pin);
    await writeFile(audioFiles(root)[0], 'modified');
    await assert.rejects(verifyUpgradePair(root, pin));
    await assert.rejects(copyUpgradePair(root, source, pin));
    await verifyUpgradePair(source, pin);
  }
  const target = await fresh(t);
  await assert.rejects(copyUpgradePair(target, source, ''), /Invalid upgrade audio hashes/);
  await assert.rejects(copyUpgradePair(target, source, pin.split(':').reverse().join(':')));
  await writeFile(secondary, 'changed');
  await assert.rejects(copyUpgradePair(target, source, pin));
  await rm(secondary);
  await assert.rejects(copyUpgradePair(target, source, pin));
});

test('isolated audio verification exposes only fixed phases and preserves a real child failure', {
  skip: process.platform === 'win32' && 'The macOS diagnostic uses descriptor 3',
}, async (t) => {
  const root = await fresh(t);
  const cli = fileURLToPath(new URL('../e2e-new-package-audio-sync.mjs', import.meta.url));
  const script = await readFile(cli, 'utf8');
  const approved = new Set([
    'inputs', 'fresh-launch', 'create-package', 'fresh-analysis', 'record-and-save', 'cold-open',
    'saved-placement', 'saved-codes', 'delay-setup', 'play-start', 'running-analysis',
    'analysis-command', 'analysis-notification', 'analysis-angle-placement', 'analysis-persistence',
    'analysis-offset', 'reanalysis-offset', 'play-progress', 'transport-state', 'transport-events',
    'global-seek', 'correction-write', 'seek-attribution', 'cleanup',
  ]);
  const marks = [...script.matchAll(/^\s+markAudioPhase\((.*)\);$/gm)].map(([_, arg]) => {
    assert.match(arg, /^"[a-z-]+"$/);
    return JSON.parse(arg);
  });
  assert.deepEqual(new Set(marks), approved);
  const upgrade = await readFile(new URL('../macos/isolated-upgrade.sh', import.meta.url), 'utf8');
  for (const line of [
    'check first-paint node scripts/e2e-new-package-audio-sync.mjs --report-upgrade-audio-phases --delay-first-paint',
    'check decoder-start node scripts/e2e-new-package-audio-sync.mjs --report-upgrade-audio-phases --delay-decoder-start',
    'check combined-delay node scripts/e2e-new-package-audio-sync.mjs --report-upgrade-audio-phases --delay-first-paint --delay-secondary-start',
  ]) assert.ok(upgrade.split(/\r?\n/).includes(line + ' --verified-upgrade-audio'));
  assert.doesNotMatch(upgrade, /--prepare-upgrade|UPGRADE_AUDIO_SHA256=/);
  assert.ok(upgrade.includes('${UPGRADE_AUDIO_SHA256:?}'));
  const verify = upgrade.indexOf('check upgrade-audio-pair node');
  assert.ok(verify > upgrade.indexOf('export E2E_APP_PATH=') && verify < upgrade.indexOf('check first-paint'));
  assert.match(upgrade, /await verifyUpgradePair\(\)/);
  for (const flags of [[], ['--report-upgrade-audio-phases']]) {
    const result = spawnSync(process.execPath, [cli, ...flags], {
      cwd: root,
      // Node rejects FFmpeg's arguments. The underlying diagnostic must fail.
      env: { ...process.env, SPORTAGLYTICS_FFMPEG_PATH: process.execPath,
        SPORTAGLYTICS_FFPROBE_PATH: process.execPath },
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe', 'pipe'],
    });
    assert.ifError(result.error);
    assert.equal(result.status, 1);
    assert.doesNotMatch(result.stderr, /hide_banner/);
    assert.match(result.stderr, /AUDIO primary encode exit-\d{1,3} elapsed_ms=\d{1,6}/);
    if (flags.length) assert.match(result.output[3],
      /^START audio-inputs\nAUDIO primary encode exit-\d{1,3} elapsed_ms=\d{1,6}\nFAIL audio-inputs\n$/);
    else assert.equal(result.output[3], '');
  }
});

test('audio diagnostics only expose bounded fields adjacent to the rejected check', async () => {
  const { rejectedCorrectionDetail } = await import('../macos/audio-correction-report.mjs');
  const detail = 'DETAIL audio-correction angle=primary ready=1 paused=yes delta_ms=-400';
  const report = line => 'START audio-correction-write\n' + line + '\nFAIL audio-correction-write\n';
  assert.equal(rejectedCorrectionDetail(report(detail)), detail);
  for (const bad of [detail + ' private', detail.replace('primary', 'path'), detail.replace('-400', '32001'),
    detail.replace('-400', '-32001'), detail + '\n' + detail, 'private\n' + detail]) {
    assert.equal(rejectedCorrectionDetail(report(bad)), null);
  }
  assert.equal(rejectedCorrectionDetail(detail), null);
});

test('rejected corrections publish bounded measurements without raw renderer fields', async () => {
  const { describeCorrection } = await import('../macos/audio-correction-report.mjs');
  assert.equal(describeCorrection({ video: 'video_1_private', before: 6.2, next: 6.739, ready: 4,
    paused: false, stack: ['private-path'] }), 'DETAIL audio-correction angle=secondary ready=4 paused=no delta_ms=539\n');
  assert.equal(describeCorrection({ video: 'video_0_private', before: 8.5, next: 8.1, ready: 1,
    paused: true }), 'DETAIL audio-correction angle=primary ready=1 paused=yes delta_ms=-400\n');
  for (const next of [NaN, 1e9, Infinity]) {
    assert.equal(describeCorrection({ video: 'secret-path', before: 0, next, ready: '<private>', paused: 'x' }),
      'DETAIL audio-correction angle=unknown ready=unknown paused=unknown delta_ms=out-of-range\n');
  }
});

test('pinned upgrade images repeat only a DNS failure and always check the downloaded bytes', {
  skip: process.platform === 'win32',
}, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'pinned-upgrade-'));
  const helper = fileURLToPath(new URL('../macos/fetch-pinned-upgrade-image.sh', import.meta.url));
  try {
    const calls = join(dir, 'calls');
    await writeFile(join(dir, 'curl'), [
      '#!/bin/bash',
      'echo "${*}" >> "$CALLS"',
      'echo synthetic-tool-output',
      'status="$SECOND"',
      'if [[ "$(wc -l < "$CALLS")" -eq 1 ]]; then status="$FIRST"; fi',
      'if [[ "$status" == 0 ]]; then printf invalid > "${!#}"; fi',
      'exit "$status"',
    ].join('\n'), { mode: 0o700 });
    const run = async (version, first, second) => {
      await writeFile(calls, '');
      const result = spawnSync('bash', [helper, version, dir], {
        env: { ...process.env, PATH: dir + ':' + process.env.PATH, CALLS: calls, FIRST: first, SECOND: second },
        encoding: 'utf8',
      });
      assert.ifError(result.error);
      return {
        status: result.status,
        calls: (await readFile(calls, 'utf8')).split('\n').filter(Boolean),
        phases: result.stdout,
        log: result.stderr,
      };
    };
    const transient = await run('0.27.0', '6', '0');
    assert.deepEqual(transient.calls, Array(2).fill(
      '--fail --location --silent --show-error --proto =https --proto-redir =https ' +
      'https://github.com/Kou-ISK/sportaglytics/releases/download/v0.27.0/SporTagLytics-0.27.0-arm64.dmg -o ' +
      join(dir, 'SporTagLytics-0.27.0-arm64.dmg'),
    ));
    assert.notEqual(transient.status, 0);
    assert.equal(transient.phases, 'STEP pinned-image-dns-retry\n');
    assert.match(transient.log, /FAILED/);
    const corrupt = await run('0.31.0', '0', '0');
    assert.notEqual(corrupt.status, 0);
    assert.equal(corrupt.phases, '');
    assert.match(corrupt.log, /FAILED/);
    assert.equal(corrupt.calls.length, 1);
    const persistent = await run('0.31.0', '6', '6');
    assert.equal(persistent.status, 6);
    assert.equal(persistent.phases, 'STEP pinned-image-dns-retry\n');
    assert.equal(persistent.calls.length, 2);
    const http = await run('0.31.0', '22', '0');
    assert.equal(http.status, 22);
    assert.equal(http.phases, '');
    assert.equal(http.calls.length, 1);
    const unknown = await run('unrecognized', '0', '0');
    assert.equal(unknown.status, 2);
    assert.equal(unknown.phases, '');
    assert.equal(unknown.calls.length, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('non-seek wait context uses event timestamps and omits private fields', async () => {
  const { captureWaitTiming } = await import('../macos/capture-wait-report.mjs');
  const wait = { eventMs: 1100, handledMs: 1176 };
  assert.equal(captureWaitTiming(wait, [
    { event: 'playing', eventMs: 100 },
    { event: 'seeking', eventMs: 800 },
    { event: 'seeked', eventMs: 950 },
    { event: 'playing', eventMs: 1110 },
    { event: 'seeking', eventMs: 1115 },
  ], [
    { wallMs: 900, bufferedEnd: 7.25, videoTime: 5, inputs: ['private'] },
    { wallMs: 1150, bufferedEnd: 10, videoTime: 6 },
  ], [
    { step: 'hidden', at: 1000 }, { step: 'stop', at: 1150 },
  ]), ' operation=hidden since_ms=100 seek_start_age_ms=300 seek_end_age_ms=150 playing_after_ms=10 sample_age_ms=200 sample_ahead_ms=2250');
  assert.equal(captureWaitTiming(wait, [], []),
    ' operation=unknown since_ms=unknown seek_start_age_ms=unknown seek_end_age_ms=unknown playing_after_ms=unknown sample_age_ms=unknown sample_ahead_ms=unknown');
});

test('fragment evidence brackets wait creation and keeps the delayed read without paths', async () => {
  const { fragmentEvidence } = await import('../macos/capture-fragment-trace.mjs');
  const frames = Array.from({ length: 120 }, (_, at) => ({
    at, callbackMs: at + 30, media: at / 1000, count: at, url: 'private',
  }));
  const reads = [
    { segment: 5, attempt: 1, at: 0, delivered: 72, failed: 73 },
    { segment: 5, attempt: 2, at: 11, delivered: 12, eof: 13 },
    ...frames.slice(20).map(f => ({ ...f, attempt: 0 })),
  ];
  const mse = frames.map(f => ({ ...f, phase: f.at % 2 ? 'updateend' : 'append' }));
  const observed = { reads, mse, frames };
  const wait = fragmentEvidence(observed, { eventMs: 80, handledMs: 100, path: 'private' });
  assert.deepEqual(wait.frames.map(f => f.at), [79, 80, 81, 82]);
  assert.equal(wait.mse.length, 6);
  assert.equal(wait.reads.length, 6);
  assert.equal(wait.reads[0].failed, 73);
  assert.equal(wait.reads[1].eof, 13);
  assert.ok(!JSON.stringify(wait).includes('private'));
  const pass = fragmentEvidence(observed);
  assert.deepEqual(pass.frames.map(f => f.at), [14, 15, 16, 17]);
  assert.equal(pass.reads.length, 2);
  assert.deepEqual(fragmentEvidence({ ...observed, frames: [] }).frames, []);
});

test('explicit clock release needs no toggle or exactly one unpressed toggle', async () => {
  const { captureClockReleased } = await import('../e2e-capture-native-window.mjs');
  const toggle = value => ({ getAttribute: name => name === 'aria-pressed' ? value : null });
  assert.equal(captureClockReleased([]), true);
  assert.equal(captureClockReleased([toggle('false')]), true);
  for (const value of ['true', null, '', 'mixed', 'False']) {
    assert.equal(captureClockReleased([toggle(value)]), false);
  }
  assert.equal(captureClockReleased([toggle('false'), toggle('false')]), false);
  assert.equal(captureClockReleased([toggle('false'), toggle('true')]), false);
});

test('passive capture return distinguishes a native show event from the method returning', async () => {
  const { EventEmitter } = await import('node:events');
  const { showCaptureWindow } = await import('../macos/capture-fragment-trace.mjs');
  const window = new EventEmitter();
  let calls = 0;
  window.webContents = { getURL: () => 'private' };
  window.showInactive = () => { calls++; };
  window.isVisible = () => false;
  const app = { BrowserWindow: { getAllWindows: () => [window] } };
  const request = { url: 'private', origin: performance.timeOrigin };
  showCaptureWindow(app, request);
  const absent = globalThis.takeCaptureReturn();
  assert.equal(absent.visible, false);
  assert.equal(absent.shown, undefined);
  assert.equal(window.listenerCount('show'), 0);
  showCaptureWindow(app, request);
  window.emit('show');
  const observed = globalThis.takeCaptureReturn();
  assert.equal(calls, 2);
  assert.ok(observed.call <= observed.returned && observed.returned <= observed.shown);
  assert.equal(globalThis.takeCaptureReturn, undefined);
  assert.equal(window.listenerCount('show'), 0);
});

test('show and wait evidence is bounded, relative to the request and contains no raw content', async () => {
  const { captureReturnEvidence } = await import('../macos/capture-fragment-trace.mjs');
  const playback = {
    operations: [{ step: 'stop', at: 44843.1 }, { step: 'show', at: 45949.1 }],
    observedUntil: 46120, visibilityAtEnd: 'visible',
    transitions: [
      { event: 'visibilitychange', eventMs: 21000, handledMs: 21003, visibility: 'hidden' },
      { event: 'playing', eventMs: 23000 },
      { event: 'playing', eventMs: 45981.4 },
      { event: 'visibilitychange', eventMs: 45972, handledMs: 46110, visibility: 'visible' },
    ],
  };
  const native = { call: 45956, returned: 45976, shown: 45968, visible: true, url: 'private' };
  const fragments = {
    taskObserver: true,
    tasks: [{ at: 45000, duration: 980, attribution: 'private' }, { at: 2000, duration: 53 }],
    mse: [{ phase: 'append', at: 45976.5, handledMs: 45977, url: 'private' },
      { phase: 'updateend', at: 45982, handledMs: 46111 }],
  };
  const pass = captureReturnEvidence(playback, fragments, native);
  assert.deepEqual(pass, {
    stop: -1106, nativeCall: 6.9, nativeReturn: 26.9, nativeShow: 18.9, visibleOnReturn: 1,
    visibility: [{ at: -24949.1, handled: -24946.1, visible: 0 }, { at: 22.9, handled: 160.9, visible: 1 }],
    end: 170.9, visibleAtEnd: 1, wait: null, handled: null, playing: null,
    taskObserver: 1,
    nearShow: { tasks: [{ at: -949.1, duration: 980 }],
      appends: [{ at: 27.4, handled: 27.9 }], updates: [{ at: 32.9, handled: 161.9 }] },
    nearWait: null,
  });
  const incident = captureReturnEvidence(playback, fragments, native,
    { eventMs: 45979, handledMs: 46112, error: 'private' });
  assert.deepEqual(incident, { ...pass, wait: 29.9, handled: 162.9, playing: 32.3, nearWait: pass.nearShow });
  const repeat = entry => Array(64).fill(entry);
  const limited = captureReturnEvidence({
    ...playback, visibilityAtEnd: 'private',
    transitions: repeat({ event: 'visibilitychange', visibility: 'private', eventMs: 'private', handledMs: Infinity }),
  }, { tasks: repeat({ at: 45979, duration: 50 }), mse: repeat(fragments.mse[0]) },
  { visible: 'private', returned: 1e12, shown: '45972' }, { eventMs: 2000 });
  assert.equal(limited.visibility.length, 4);
  assert.equal(limited.nativeReturn, null);
  assert.equal(limited.nativeShow, null);
  assert.equal(limited.visibleOnReturn, null);
  assert.equal(limited.nearShow.tasks.length, 4);
  assert.equal(limited.nearShow.appends.length, 2);
  assert.deepEqual(limited.nearWait.tasks, []);
  assert.equal(JSON.stringify(limited).includes('private'), false);
  assert.equal(captureReturnEvidence({ operations: [] }, fragments, native), null);
});

test('capture boundary diagnostics distinguish packet ends, stream ends and underflow', async () => {
  const { trackBoundary, bufferingEvents } = await import('../macos/capture-boundary-evidence.mjs');
  const sample = {
    streams: [{ index: 0, codec_type: 'video', start_time: '0', duration: '2' }],
    packets: [0, 1.667, 1.833].map(pts => ({
      stream_index: 0, pts_time: String(pts), duration_time: '0.033', flags: pts ? '_' : 'K',
    })),
  };
  const report = trackBoundary(sample, sample, 'video', 2);
  assert.equal(report.packetGapMs, 134);
  assert.equal(report.streamGapMs, 0);
  assert.equal(report.previousStepMs, 166);
  assert.equal(trackBoundary(sample, sample, 'audio', 2), null);
  assert.deepEqual(bufferingEvents({
    audio_buffering_state: { state: 'BUFFERING_HAVE_NOTHING', reason: 'DEMUXER_UNDERFLOW' },
    video_buffering_state: { state: 'BUFFERING_HAVE_ENOUGH', reason: 'secret' },
    url: 'secret',
  }), [
    { track: 'audio', state: 'BUFFERING_HAVE_NOTHING', reason: 'DEMUXER_UNDERFLOW' },
    { track: 'video', state: 'BUFFERING_HAVE_ENOUGH', reason: 'unknown' },
  ]);
});

test('reanalysis attributes each seek to one earlier correction even across playback startup', async () => {
  const { normalCorrection, firstUnattributedSeek } = await import('../macos/audio-correction-report.mjs');
  const write = { kind: 'setter', instance: 1, video: 'video_1_html5_api',
    at: 100, before: 0, next: 0.2, paused: false, ready: 2 };
  const seek = { kind: 'seeking', instance: 1, video: write.video, time: write.next,
    at: 130, eventAt: 105 };
  const running = { kind: 'running', at: 110 };
  assert.equal(firstUnattributedSeek([write, running, seek]), -1);
  assert.equal(firstUnattributedSeek([seek, write]), 0);
  assert.equal(firstUnattributedSeek([write, seek, seek]), 2);
  for (const mismatch of [{ instance: 2 }, { video: 'video_0_html5_api' },
    { eventAt: 99 }, { time: 0.22 }]) {
    assert.equal(firstUnattributedSeek([write, { ...seek, ...mismatch }]), 1);
  }
  for (const next of [0.149, 0.30]) assert.ok(normalCorrection({ ...write, next }));
  for (const invalid of [{ next: 0.1489 }, { next: 0.3001 }, { paused: true },
    { ready: 1 }, { video: 'video_0_html5_api' }]) {
    assert.equal(normalCorrection({ ...write, ...invalid }), false);
    assert.equal(firstUnattributedSeek([{ ...write, ...invalid }, running,
      { ...seek, time: invalid.next ?? seek.time }]), 2);
  }
});

test('only a delayed, paused and buffered secondary may follow the ready primary before play', async () => {
  const { startupPlacements, normalCorrection, firstUnattributedSeek } =
    await import('../macos/audio-correction-report.mjs');
  const scenario = { delaySecondary: true, offset: 1.25 };
  const video = 'video_1_html5_api';
  const pending = { primaryTime: 4.053, primaryPlaying: true, primaryReady: 4,
    samePair: true, secondaryStable: true, buffered: true };
  const write = { kind: 'setter', video, instance: 2, at: 100, before: 5.25,
    next: 5.303, ready: 4, paused: true, pending };
  const play = { kind: 'play', video, instance: 2, eventAt: 110, at: 112 };
  const running = { kind: 'running', at: 120 };
  const late = { kind: 'seeking', video, instance: 2, time: write.next, eventAt: 101, at: 130 };
  const trace = [write, play, running, late];
  assert.equal(normalCorrection(write), false);
  assert.ok(startupPlacements(trace, scenario).has(write));
  assert.equal(firstUnattributedSeek(trace, scenario), -1);
  assert.equal(firstUnattributedSeek([...trace, late], scenario), 4);
  for (const other of [undefined, { ...scenario, delaySecondary: false }, { ...scenario, offset: 1.24 }])
    assert.equal(firstUnattributedSeek(trace, other), 3);
  for (const altered of [
    [running, write, play], [play, write, running], [write, running],
    [write, { ...play, eventAt: 99 }, running], [write, { ...play, instance: 3 }, running],
  ]) assert.equal(startupPlacements(altered, scenario).size, 0);
  for (const change of [
    { pending: undefined }, { paused: false }, { ready: 2 }, { before: 5.26 },
    { before: 5 }, { before: 5.4 }, { video: 'video_0_html5_api' },
    ...[{ primaryTime: 4.049 }, { primaryPlaying: false }, { primaryReady: 2 },
      { samePair: false }, { secondaryStable: false }, { buffered: false }].map(
      edit => ({ pending: { ...pending, ...edit } })),
  ]) {
    assert.equal(firstUnattributedSeek([{ ...write, ...change }, play, running, late], scenario), 3);
  }
});

test('capture wait report does not infer underflow from recovery or expose unrelated players', async () => {
  const { capturePipelineTiming, isCapturePipelineDetail } = await import('../macos/capture-wait-report.mjs');
  const wait = { eventMs: 3000 };
  const fragments = {
    frames: [{ at: 2900, callbackMs: 2985 }, { at: 3370, callbackMs: 3380 }],
    mse: [{ phase: 'updateend', at: 550 }, { phase: 'updateend', at: 3400 }],
    tasks: [{ at: 2980, duration: 51 }],
  };
  const events = [
    { track: 'video', state: 'BUFFERING_HAVE_ENOUGH', rendererMs: 1000 },
    { track: 'audio', state: 'BUFFERING_HAVE_ENOUGH', rendererMs: 3012 },
    { track: 'pipeline', state: 'BUFFERING_HAVE_ENOUGH', rendererMs: 3092 },
  ];
  const detail = capturePipelineTiming(wait, fragments, { source: 'primary', events });
  assert.equal(detail, 'DETAIL capture-pipeline empty=unknown reason=unknown audio_ms=12 video_ms=unknown pipeline_ms=92 frame_gap_ms=470 callback_ms=85 append_age_ms=2450 long_task_ms=51');
  assert.ok(isCapturePipelineDetail(detail));
  for (const bad of [detail + ' private', detail.replace('unknown', '/path'),
    detail.replace('audio_ms=12', 'audio_ms=123456789')]) assert.ok(!isCapturePipelineDetail(bad));
  events.push({ track: 'audio', state: 'BUFFERING_HAVE_NOTHING', rendererMs: 2995, reason: 'DECODER_UNDERFLOW' });
  assert.match(capturePipelineTiming(wait, fragments, { source: 'primary', events }),
    /empty=audio reason=DECODER_UNDERFLOW/);
  assert.match(capturePipelineTiming(wait, fragments, { source: 'unattributed', events }),
    /empty=unknown reason=unknown audio_ms=unknown/);
});

test('buffering diagnosis separates coincident tracks, recoveries and later stalls', async () => {
  const { pendingUnderflows, capturePipelineTiming } = await import('../macos/capture-wait-report.mjs');
  const wait = { eventMs: 5000 };
  const audio = { track: 'audio', state: 'BUFFERING_HAVE_NOTHING', rendererMs: 4988.1, reason: 'DECODER_UNDERFLOW' };
  const video = { ...audio, track: 'video', rendererMs: 4988.16, reason: 'DEMUXER_UNDERFLOW' };
  const media = { source: 'primary', events: [
    video, { ...audio, rendererMs: 5000.1 }, audio,
    { ...video, track: 'pipeline', rendererMs: 3999 },
  ] };
  assert.deepEqual(pendingUnderflows(wait, media), [
    { track: 'audio', reason: 'DECODER_UNDERFLOW', ageUs: 11900 },
    { track: 'video', reason: 'DEMUXER_UNDERFLOW', ageUs: 11840 },
  ]);
  const traces = { mse: [], frames: [], tasks: [] };
  assert.match(capturePipelineTiming(wait, traces, media), /empty=audio reason=DECODER_UNDERFLOW/);
  media.events.push({ ...audio, state: 'BUFFERING_HAVE_ENOUGH', rendererMs: 4999 });
  assert.match(capturePipelineTiming(wait, traces, media), /empty=video reason=DEMUXER_UNDERFLOW/);
  assert.deepEqual(pendingUnderflows({ eventMs: 9000 }, media), []);
  assert.deepEqual(pendingUnderflows(wait, { ...media, source: 'unattributed' }), []);
});

test('Capture correlates the first non-seek wait with its contiguous range and later seek separately', async () => {
  const { captureWaitReport } = await import('../macos/capture-wait-report.mjs');
  const wait = {time:14.754227, seeking:false, readyState:2, eventMs:1000, handledMs:1005,
    sameSource:true, ranges:[[10,20.194375]], producer:{availableEnd:20.021}};
  const trace = [{wallMs:900,sameSource:true,totalVideoFrames:340,droppedVideoFrames:23},
    {wallMs:1400,sameSource:true,totalVideoFrames:349,droppedVideoFrames:24}];
  const transitions = [{event:'playing',eventMs:1206},{event:'seeking',eventMs:1378}];
  const [first,second] = captureWaitReport({waits:[wait,{...wait,eventMs:1500,handledMs:1500,
    seeking:true,ranges:[[0,14],[15,22]]}],trace,transitions});
  assert.deepEqual(first,{time:wait.time,seeking:false,ready:2,dispatchMs:5,contiguousMs:5440,
    producerMs:5267,playingMs:206,seekingMs:378,sampleMs:500,frames:9,drops:1});
  assert.equal(second.contiguousMs,0);
  assert.equal(second.seeking,true);
  assert.equal(second.playingMs,null);
  assert.equal(second.frames,null);
  transitions.push({event:'emptied',eventMs:1230});
  assert.equal(captureWaitReport({waits:[wait],trace,transitions})[0].frames,null);
});

test('release inputs keep source bytes per recipe, scenario and occurrence for the signed app', async () => {
  const { videoInputs } = await import('../macos/release-video-input.mjs');
  const root = await mkdtemp(join(tmpdir(), 'release-video-'));
  const scenario = 'e2e-synthetic.mjs';
  const args = ['-f', 'lavfi', '-i', 'color=c=blue:s=320x180:d=3', '-c:v', 'h264_videotoolbox'];
  const { mkdirSync, writeFileSync, readdirSync } = await import('node:fs');
  const output = (folder) => {
    mkdirSync(join(root,folder));
    return join(root,folder,'映像 #1.mp4');
  };
  const never = () => assert.fail('signed suite must not regenerate a fixture');
  try {
    let count = 0;
    const encode = (tool, argv) => {
      assert.equal(tool,'ffmpeg');
      writeFileSync(argv.at(-1),'sample-'+(++count));
    };
    const create = videoInputs({mode:'create',root,scenario,run:encode});
    const signed = (name=scenario) => videoInputs({mode:'reuse',root,scenario:name,run:never});
    const consume = signed();
    for (const i of [1,2]) {
      const src=output('source'+i);
      create('ffmpeg',[...args,src]);
      await writeFile(src,'mutated by a scenario');
      const dest=output('signed'+i);
      consume('ffmpeg',[...args,dest]);
      assert.equal(await readFile(dest,'utf8'),'sample-'+i);
    }
    const other=output('other');
    assert.throws(()=>signed('e2e-other.mjs')('ffmpeg',[...args,other]));
    assert.throws(()=>signed()('ffmpeg',[...args,'-y',other]));
    assert.throws(()=>signed()('ffmpeg',['-i','source.mp4','-c:v','h264_videotoolbox',other]));
    assert.throws(()=>consume('ffmpeg',[...args,other]));
    await writeFile(other,'keep existing');
    assert.throws(()=>signed()('ffmpeg',[...args,other]),{code:'EEXIST'});
    assert.equal(await readFile(other,'utf8'),'keep existing');
    const dir=join(root,'release-video-inputs');
    for(const item of readdirSync(dir).filter(name=>name.endsWith('.mp4')))
      await writeFile(join(dir,item),'damaged');
    assert.throws(()=>signed()('ffmpeg',[...args,output('signed-bad')]),{name:'AssertionError'});
    assert.throws(()=>videoInputs({mode:'create',root,scenario,run:()=>{throw Error('encode failed');}})('ffmpeg',[...args,output('failed')]),/encode failed/);
    videoInputs({run:encode})('ffmpeg',[...args,output('ordinary')]);
    assert.equal(count,3);
  } finally {
    await rm(root,{recursive:true,force:true});
  }
});

test('external file handoff emits once outside the inspector and verifies the receipt', async () => {
  const {openFileOnce} = await import('../e2e-open-file-once.mjs');
  for (const mode of ['ok','ignored','throw','not-prevented']) {
    let count = 0, disposed = false;
    const desktop = {
      async evaluateHandle(fn, path) {
        const state = fn({app:{emit(key, event, file) {
          count++;
          if (mode === 'throw') throw Error('simulated');
          if (mode !== 'not-prevented') event.preventDefault();
          return key === 'open-file' && file === 'fixture' && mode !== 'ignored';
        }}},path);
        assert.equal(count,0);
        return {jsonValue:async()=>state,dispose:async()=>{disposed=true;}};
      },
    };
    const result = openFileOnce(desktop,'fixture',async()=>{
      await new Promise(resolve=>setImmediate(resolve));
      return 'observed';
    });
    if(mode==='ok') assert.equal(await result,'observed');
    else await assert.rejects(result);
    assert.equal(count,1);
    assert.equal(disposed,true);
  }
});

test('report errors identify the innermost allowed operation without exposing message data', {
  skip: process.platform === 'win32' && 'Signed diagnostics use the Mac file descriptor',
}, async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'signed-nested-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const entry = join(root, 'e2e-label-mode-removal.mjs');
  await writeFile(entry, "import { run } from './e2e-report-packages.mjs';\nrun();");
  await writeFile(join(root, 'e2e-report-packages.mjs'),
    "import { inner } from './e2e-report-playlist.mjs';\nexport function run() { inner(); }");
  await writeFile(join(root, 'e2e-report-playlist.mjs'),
    "function stop() { throw Error('private-content'); }\nexport function inner() { stop(); }");
  const child = spawnSync(process.execPath, [
    '--import', new URL('../macos/scenario-failure-line.mjs', import.meta.url).href, entry,
  ], { stdio: ['ignore', 'ignore', 'ignore', 'ignore', 'pipe'], encoding: 'utf8' });
  assert.equal(child.status, 1);
  assert.equal(child.output[4], '2:report-playlist:1:2');
});
