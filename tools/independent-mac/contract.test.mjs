import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import {
  head,
  tag,
  version,
  architectures,
  dmg,
  media,
  baselines,
  plan,
  refs,
  summary,
  evidenceFiles,
  checkRefs,
  pinnedSteps,
  adapt,
  approval,
  isolation,
} from './contract.mjs';

const file = (name) =>
  readFileSync(new URL('../../' + name, import.meta.url), 'utf8');
const sha = 'a'.repeat(64);
const commit = 'b'.repeat(40);
test('no partial ref set, moved tag or pre-existing release', () => {
  const lines = refs.map((ref) => head + '\t' + ref);
  checkRefs(lines.join('\n'), []);
  for (const line of lines) {
    assert.throws(() =>
      checkRefs(lines.filter((x) => x !== line).join('\n'), []),
    );
    assert.throws(() =>
      checkRefs(lines.join('\n').replace(line, line.replace(head, commit)), []),
    );
  }
  assert.throws(() => checkRefs(lines.join('\n'), [tag]));
});
test('manual modes are explicit, separate, and consume the exact prior review digest', () => {
  const run = randomUUID();
  approval('dry-run', []);
  approval('publish', [commit, '--approve-publish', run, sha]);
  for (const args of [
    [],
    [commit, '--approve-verify'],
    [commit, '--approve-tap', run, sha],
    [commit, '--approve-publish', '../another', sha],
    [commit, '--approve-publish', run, ''],
  ]) {
    assert.throws(() => approval('publish', args));
  }
  assert.throws(() => approval('dry-run', ['--approve-publish']));
});
test('VM and console must match the dedicated account', () => {
  const vm = {
    platform: 'darwin',
    arch: 'arm64',
    model: 'VirtualMac2,1',
    user: 'temporary',
    uid: 503,
    consoleUid: 503,
    groups: ['staff'],
    home: '/Users/temporary',
    actualHome: '/Users/temporary',
  };
  isolation(vm);
  for (const patch of [
    { platform: 'linux' },
    { model: 'Mac15,4' },
    { arch: 'x64' },
    { groups: ['admin'] },
    { uid: 0 },
    { consoleUid: 502 },
    { actualHome: '/tmp/home' },
  ])
    assert.throws(() => isolation({ ...vm, ...patch }));
});
test('pinned workflow and all five external guard adapters', () => {
  const workflow = file('.github/workflows/release.yml');
  const steps = pinnedSteps(workflow);
  assert.match(
    steps.get('Security audit'),
    /^pnpm audit && pnpm audit --prod$/,
  );
  assert.match(steps.get('Quality gates'), /pnpm run test:ci/);
  assert.match(
    steps.get('Run Electron E2E'),
    /llama:prepare:mac[\s\S]*RELEASE_CAPTURE_INPUTS=create/,
  );
  assert.throws(() => pinnedSteps(workflow + ' '));
  for (const path of [
    'macos/private-capture-control.sh',
    'macos/isolated-upgrade.sh',
    'macos/verify-previous-documents.sh',
    'e2e-previous-release-documents.mjs',
    'e2e-synthetic-first-run.mjs',
  ]) {
    const text = file('scripts/' + path);
    const script = adapt(text, path.endsWith('.sh'));
    assert.match(script, /guard\.mjs/);
    assert.doesNotMatch(
      script,
      /github-hosted|node scripts\/e2e-(previous-release-documents|synthetic-first-run)/,
    );
    assert.throws(() => adapt(script, path.endsWith('.sh')));
    assert.throws(() => adapt(text + text, path.endsWith('.sh')));
  }
});
function fixture() {
  const reports = {},
    assets = {
      [media]: sha,
      'native-playback-sources-0.41.4-darwin-arm64-abcdef0123456789.tar.gz':
        sha,
    };
  for (const arch of architectures) {
    reports[arch] = {
      schemaVersion: 1,
      version,
      arch,
      head,
      notarized: true,
      stapled: true,
      gatekeeperAccepted: true,
      developerIdNativeFiles: 3,
      appTreeSha256: sha,
      dmgSha256: sha,
      payload: { arch, passed: true },
      path: '/Users/private',
    };
    assets[dmg(arch)] = sha;
  }
  return {
    runId: randomUUID(),
    toolCommit: commit,
    reports,
    assets,
    gates: [...plan],
    inputs: {
      ...Object.fromEntries(
        evidenceFiles.map((path) => [path.split('/').at(-1), sha]),
      ),
      ...baselines,
    },
  };
}
test('sanitized summary binds both final DMGs and every gate, input and source', () => {
  assert.doesNotMatch(
    JSON.stringify(summary(fixture())),
    /Users|workflowRun|actions\/runs/,
  );
  for (const gate of plan) {
    const candidate = fixture();
    candidate.gates = candidate.gates.filter((name) => name !== gate);
    assert.throws(() => summary(candidate));
  }
  for (const arch of architectures) {
    for (const patch of [
      { arch: 'bad' },
      { version: 'old' },
      { head: commit },
      { notarized: false },
      { stapled: false },
      { gatekeeperAccepted: false },
      { payload: { arch, passed: false } },
      { dmgSha256: 'c'.repeat(64) },
      { developerIdNativeFiles: 2 },
    ]) {
      const data = fixture();
      Object.assign(data.reports[arch], patch);
      assert.throws(() => summary(data));
    }
  }
  for (const mutate of [
    (data) => delete data.assets[media],
    (data) => {
      data.assets['debug.log'] = sha;
    },
    (data) => {
      data.inputs[Object.keys(baselines)[0]] = sha;
    },
    (data) => {
      data.runId = '123';
    },
  ]) {
    const data = fixture();
    mutate(data);
    assert.throws(() => summary(data));
  }
});
