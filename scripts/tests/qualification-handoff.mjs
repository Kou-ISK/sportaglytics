import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { scenarios } from '../e2e-scenarios.mjs';
import { stage } from '../qualification-fixture.mjs';
import {
  pin,
  verifyAttempt,
  filesFor,
  verifyPhases,
  checkInputs,
} from '../qualified-release-attempt.mjs';
import {
  trustedQualification,
  restore,
  publicBytes,
  downloadFiles,
} from '../qualification-github.mjs';
import { checkCask, checkVersionOrder } from '../qualification-cli.mjs';

const digest = (bytes) =>
  'sha256:' + createHash('sha256').update(bytes).digest('hex');
async function fixture(t) {
  const { directory, context, receiptDigest } = await stage(t);
  const { head } = context;
  const ok = { status: 'completed', conclusion: 'success' };
  const run = {
    ...ok,
    id: 123,
    run_attempt: 2,
    path: '.github/workflows/release.yml',
    workflow_id: 207232056,
    repository: { id: 672263689, full_name: context.repository },
    head_repository: { id: 672263689 },
    event: 'workflow_dispatch',
    head_branch: 'main',
    head_sha: head,
    run_started_at: new Date(Date.now() - 60000),
    updated_at: new Date(),
  };
  const job = async (name, id, file) => {
    const steps = [];
    if (file) {
      const text = await readFile(
        new URL('../../.github/workflows/' + file, import.meta.url),
        'utf8',
      );
      for (const [, kind, value] of text.matchAll(
        /^      - (name|run|uses): (.+)\r?$/gm,
      )) {
        const label = kind === 'name' ? value : 'Run ' + value;
        if (label === 'Recheck identity before publication') break;
        if (!label.startsWith('Reject a Windows artifact'))
          steps.push({ name: label, ...ok });
      }
    }
    return {
      ...ok,
      id,
      name,
      run_attempt: 2,
      run_id: 123,
      head_sha: head,
      steps,
    };
  };
  const artifact = {
    id: 88,
    expired: false,
    created_at: new Date(Date.now() - 1000),
    expires_at: new Date(Date.now() + 800000),
    workflow_run: {
      id: 123,
      head_sha: head,
      repository_id: 672263689,
      head_repository_id: 672263689,
      head_branch: 'main',
    },
    name: 'qualified-' + head + '-123-2',
    digest: digest('artifact'),
  };
  const data = new Map();
  const draft = {
    id: 432,
    draft: true,
    prerelease: false,
    tag_name: context.candidateTag,
    assets: [],
  };
  for (const name of await readdir(directory)) {
    const bytes = await readFile(join(directory, name));
    const id = data.size + 1;
    draft.assets.push({
      name,
      id,
      digest: digest(bytes),
      size: bytes.length,
      state: 'uploaded',
    });
    data.set(id, bytes);
  }
  const seal = await job('Qualified ' + pin(context, draft, artifact), 3);
  seal.steps = [{ ...ok, name: 'Confirm qualification digest' }];
  const jobs = [
    await job('windows / Windows media and desktop', 1, 'windows.yml'),
    await job('release', 2, 'release.yml'),
    seal,
    { ...(await job('promotion', 4)), conclusion: 'skipped' },
  ];
  const stream = async function* (id) {
    yield data.get(id);
  };
  return {
    input: { context, run, jobs, artifact, draft },
    directory,
    receiptDigest,
    stream,
  };
}
test('qualify explicitly opts into both platforms, promotion never falls back to a build', () => {
  const args = {
    RELEASE_PUBLISH: 'false',
    INCLUDE_WINDOWS: 'false',
    WINDOWS_RESULT: 'skipped',
    HANDOFF: 'standard',
    ALLOW_PUBLIC_ARTIFACTS: 'false',
    QUALIFIED_RUN: '',
    GITHUB_RUN_ID: '567',
    GITHUB_RUN_ATTEMPT: '1',
  };
  assert.equal(checkInputs(args).runId, '567');
  assert.throws(() => checkInputs({ ...args, HANDOFF: 'qualify' }));
  const full = {
    ...args,
    HANDOFF: 'qualify',
    ALLOW_PUBLIC_ARTIFACTS: 'true',
    INCLUDE_WINDOWS: 'true',
    WINDOWS_RESULT: 'success',
  };
  assert.equal(checkInputs(full).attempt, '1');
  for (const change of [
    { ALLOW_PUBLIC_ARTIFACTS: 'false' },
    { WINDOWS_RESULT: 'skipped' },
    { HANDOFF: 'typo' },
    { RELEASE_PUBLISH: 'true' },
    { QUALIFIED_RUN: '123.1' },
  ])
    assert.throws(() => checkInputs({ ...full, ...change }));
  for (const mode of ['promote', 'tap-only']) {
    const next = {
      ...full,
      HANDOFF: mode,
      ALLOW_PUBLIC_ARTIFACTS: 'false',
      RELEASE_PUBLISH: 'true',
      QUALIFIED_RUN: '123.2',
    };
    assert.deepEqual(checkInputs(next), { runId: '123', attempt: '2' });
    for (const id of [
      '',
      '123',
      '12.0',
      '12.1/../2',
      '12.3\n',
      '567.1',
      '600.1',
      '123.4;exit',
    ])
      assert.throws(() => checkInputs({ ...next, QUALIFIED_RUN: id }));
  }
});
test('all 44 scenarios required in order in each suite, including failed and repeated outcomes', () => {
  const lines = ['source-scenario', 'scenario'].flatMap((kind) =>
    scenarios.flatMap((name) => [
      'START ' + kind + ' ' + name,
      'PASS ' + kind + ' ' + name,
    ]),
  );
  const phases = (records) =>
    verifyPhases(records.slice(0, 88).join('\n'), records.slice(88).join('\n'));
  phases(lines);
  assert.throws(() => verifyPhases(lines.join('\n'), ''));
  for (const records of [
    lines.slice(0, -1),
    [...lines, lines[0]],
    ['FAIL scenario live-capture', ...lines],
    lines.slice(88),
    lines.slice().reverse(),
  ])
    assert.throws(() => phases(records));
});
test('GitHub evidence to flat files to downloaded public bytes, without filesystem names from input', async (t) => {
  const { input, stream, directory, receiptDigest } = await fixture(t);
  const { context, draft, run, artifact, jobs } = input;
  const responses = {
    'runs/123': run,
    'runs/123/attempts/2/jobs?per_page=100': { jobs, total_count: jobs.length },
    'runs/123/artifacts?per_page=100': {
      artifacts: [artifact],
      total_count: 1,
    },
    'artifacts/88': artifact,
  };
  const get = (key) => responses[key];
  const proof = await trustedQualification(context, get, () => draft);
  assert.equal(proof.receiptDigest, receiptDigest);
  const result = await restore(context, proof, stream);
  t.after(() => rm(result.root, { recursive: true, force: true }));
  const published = {
    ...draft,
    draft: false,
    tag_name: 'v1.2.3',
    assets: draft.assets.filter((a) => a.name !== 'qualified-bytes.json'),
  };
  const output = join(result.root, 'public');
  await publicBytes(published, context, proof, output, stream);
  assert.equal(result.names.length, 8);
  for (const name of result.names)
    assert.deepEqual(
      await readFile(join(directory, name)),
      await readFile(join(output, name)),
    );
  const changed = structuredClone(published);
  changed.assets[0].digest = digest('different');
  await assert.rejects(
    publicBytes(changed, context, proof, output + 'wrong', stream),
  );
  responses['runs/123/artifacts?per_page=100'].total_count = 2;
  await assert.rejects(
    trustedQualification(context, get, () => draft),
    /truncated/,
  );
});
test('reject incomplete job sets, attempt mixing, wrong repository, references, failed, stale and switched records', async (t) => {
  const { input } = await fixture(t);
  verifyAttempt(input);
  for (const change of [
    (x) => {
      x.context.candidateRef = 'f'.repeat(40);
    },
    (x) => {
      x.run.conclusion = 'failure';
    },
    (x) => {
      x.run.head_repository.id = 7;
    },
    (x) => {
      x.run.workflow_id = 9;
    },
    (x) => {
      x.run.head_sha = 'd'.repeat(40);
    },
    (x) => {
      x.run.head_branch = 'candidate';
    },
    (x) => {
      x.run.event = 'pull_request';
    },
    (x) => {
      x.run.run_attempt = 3;
    },
    (x) => {
      x.jobs[0].run_attempt = 1;
    },
    (x) => {
      x.jobs[0].run_id = 124;
    },
    (x) => {
      x.jobs[1].conclusion = 'cancelled';
    },
    (x) => {
      x.jobs[2].name += '2';
    },
    (x) => {
      x.jobs.pop();
    },
    (x) => {
      x.artifact.id = 89;
    },
    (x) => {
      x.artifact.expired = true;
    },
    (x) => {
      x.artifact.name = 'old';
    },
    (x) => {
      x.artifact.expires_at = new Date(0);
    },
    (x) => {
      x.artifact.created_at = new Date(0);
    },
    (x) => {
      x.artifact.digest = digest('replaced');
    },
    (x) => {
      x.draft.assets[0].digest = digest('replaced');
    },
    (x) => {
      x.draft.assets.shift();
    },
    (x) => {
      x.draft.assets.push(x.draft.assets[0]);
    },
    (x) => {
      x.draft.assets[0].name = '../unsafe';
    },
    (x) => {
      x.draft.assets[0].id = x.draft.assets[1].id;
    },
    (x) => {
      x.draft.assets[0].state = 'open';
    },
    (x) => {
      x.context.tree = 'e'.repeat(40);
    },
    (x) => {
      x.draft.tag_name = 'v1.2.3-rc.2';
    },
    (x) => {
      x.draft.draft = false;
    },
  ]) {
    const bad = structuredClone(input);
    change(bad);
    assert.throws(() => verifyAttempt(bad), /Qualification|Candidate bytes/);
  }
  for (const i of [0, 1, 2])
    for (let j = 0; j < input.jobs[i].steps.length; j++) {
      const bad = structuredClone(input);
      bad.jobs[i].steps[j].conclusion = 'skipped';
      assert.throws(() => verifyAttempt(bad));
      bad.jobs[i].steps.splice(j, 1);
      assert.throws(() => verifyAttempt(bad));
    }
});
test('unsafe paths and truncated streams cannot produce a valid download', async (t) => {
  const {
    input: { context, draft },
    directory,
  } = await fixture(t);
  const file = filesFor(draft, context, true)[0];
  let i = 0;
  const stream = async function* () {
    yield Buffer.from('x');
  };
  for (const name of [
    '../file',
    'C:\\windows',
    'a/b',
    '\\absolute',
    '.',
    '..',
    '/x',
    '--arg',
    'x\0',
    'x\n',
  ]) {
    await assert.rejects(
      downloadFiles([{ ...file, name }], directory + ++i, stream),
      /unsafe/,
    );
  }
  await assert.rejects(
    downloadFiles([file], directory + 'short', stream),
    /truncated/,
  );
});
test('Tap recovery rejects downgrades and same-version substitutions', () => {
  assert.throws(() => checkVersionOrder('abc\trefs/tags/v1.1.0', '1.0.9'));
  checkVersionOrder('abc\trefs/tags/v0.45.9', '0.45.10');
  const input = '  version "0.45.3"\n';
  checkCask(input, '0.45.3', input);
  checkCask(input, '0.45.10', 'new');
  assert.throws(() => checkCask(input, '0.44.3', 'old'));
  assert.throws(() => checkCask(input, '0.45.3', 'changed'));
});

test('dispatch CLI retains, inspects, promotes the same eight files and repairs only Tap without rebuilding', async (t) => {
  const { execFileSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const { mkdir, writeFile, copyFile, appendFile } =
    await import('node:fs/promises');
  const { dirname } = await import('node:path');
  const { prepare } = await import('../qualification-fixture.mjs');
  const { input } = await fixture(t);
  const { dist, context, macReports, windows } = await prepare(t);
  const root = dirname(dist);
  const write = (file, contents) => writeFile(join(root, file), contents);
  const save = (file, value) => write(file, JSON.stringify(value));
  await mkdir(join(dist, 'mac-verification'));
  await mkdir(join(root, 'scripts/macos'), { recursive: true });
  await copyFile(
    new URL('../macos/release-guard.mjs', import.meta.url),
    join(root, 'scripts/macos/release-guard.mjs'),
  );
  await save('package.json', { version: context.version });
  await save('input.json', input);
  await write('CHANGELOG.md', '## [1.2.3]\n\nSynthetic release');
  for (const arch of ['x64', 'arm64'])
    await save(
      'dist/mac-verification/final-' + arch + '.json',
      macReports[arch],
    );
  await save('dist/windows-release.json', windows);
  await save('native-sources.log', {
    nativeManifestSHA256: context.nativeManifestSha256,
    sha256: context.nativeArchiveSha256,
  });
  for (const name of ['source', 'signed']) {
    const label = name === 'source' ? 'source-scenario' : 'scenario';
    await write(
      name + '-phases.log',
      scenarios
        .flatMap((s) => ['START ' + label + ' ' + s, 'PASS ' + label + ' ' + s])
        .join('\n'),
    );
  }
  const invoke = (mode, step, extra = {}) => {
    const first = mode === 'qualify';
    const env = {
      GITHUB_REPOSITORY: context.repository,
      GITHUB_SHA: context.head,
      GITHUB_REF: context.ref,
      GITHUB_EVENT_NAME: context.event,
      GITHUB_WORKFLOW_REF:
        context.repository + '/.github/workflows/release.yml@refs/heads/main',
      GITHUB_WORKFLOW_SHA: context.head,
      GITHUB_RUN_ID: first ? '123' : '555',
      GITHUB_RUN_ATTEMPT: first ? '2' : '1',
      QUALIFIED_RUN: first ? '' : '123.2',
      ALLOW_PUBLIC_ARTIFACTS: String(first),
      INCLUDE_WINDOWS: 'true',
      WINDOWS_RESULT: 'success',
      RELEASE_PUBLISH: String(mode === 'promote' || mode === 'tap-only'),
      EXPECTED_SHA: context.head,
      RELEASE_VERSION: context.version,
      RELEASE_CANDIDATE_TAG: context.candidateTag,
      HANDOFF: mode,
      RUNNER_TEMP: root,
      TEMP: root,
      TMP: root,
      TMPDIR: root,
      GITHUB_OUTPUT: join(root, 'output'),
      EVIDENCE_ID: '88',
      EVIDENCE_DIGEST: input.artifact.digest.slice(7),
      ...extra,
    };
    if (process.platform === 'win32') env.SystemRoot = process.env.SystemRoot;
    return execFileSync(
      process.execPath,
      [
        '--import',
        new URL('./qualification-transport.mjs', import.meta.url).href,
        fileURLToPath(
          new URL(
            mode === 'standard'
              ? '../publication-bytes.mjs'
              : '../qualification-cli.mjs',
            import.meta.url,
          ),
        ),
        step,
      ],
      { cwd: root, env, stdio: 'pipe', encoding: 'utf8' },
    );
  };
  assert.throws(() => invoke('qualify', 'retain', { GITHUB_ACTIONS: 'true' }));
  invoke('qualify', 'validate');
  invoke('qualify', 'retain');
  assert.throws(() => invoke('qualify', 'retain'));
  const inspection = invoke('inspect', 'promote');
  assert.match(inspection, /Release identity verified: .*publish=false/);
  assert.match(inspection, /before stable tag/);
  assert.equal((await readdir(root)).includes('stable.json'), false);
  assert.match(
    invoke('promote', 'promote'),
    /Release identity verified: .*publish=true/,
  );
  assert.throws(() => invoke('promote', 'promote'));
  await mkdir(join(root, 'homebrew-tap/Casks'), { recursive: true });
  const cask = 'homebrew-tap/Casks/sportaglytics.rb';
  await write(cask, '  version "1.2.2"\n');
  invoke('tap-only', 'promote');
  invoke('tap-only', 'tap');
  assert.match(await readFile(join(root, cask), 'utf8'), /version "1.2.3"/);
  const stable = {
    RELEASE_PUBLISH: 'true',
    GITHUB_RUN_ID: '123',
    GITHUB_RUN_ATTEMPT: '2',
    GITHUB_OUTPUT: join(root, 'local-output'),
  };
  const publish = (phase, overrides = {}) =>
    invoke('standard', phase, { ...stable, ...overrides });
  assert.throws(() => publish('bind', { RELEASE_PUBLISH: 'false' }));
  assert.throws(() => publish('bind', { WINDOWS_RESULT: 'skipped' }));
  publish('bind');
  stable.EXPECTED_RECEIPT = (await readFile(stable.GITHUB_OUTPUT, 'utf8'))
    .trim()
    .slice('receipt='.length);
  assert.match(stable.EXPECTED_RECEIPT, /^[a-f0-9]{64}$/);
  publish('confirm');
  assert.throws(() => publish('confirm', { GITHUB_RUN_ATTEMPT: '3' }));
  assert.throws(() => publish('confirm', { EXPECTED_RECEIPT: '' }));
  publish('verify-public');
  await appendFile(join(root, 'asset-200'), 'changed');
  assert.throws(() => publish('verify-public'));
  await appendFile(join(dist, 'SHA256SUMS.txt'), 'changed');
  assert.throws(() => publish('confirm'));
  assert.throws(() => invoke('tap-only', 'promote'));
});
