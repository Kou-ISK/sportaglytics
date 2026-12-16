#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import { basename, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import {
  readlinkSync,
  createReadStream,
  readFileSync,
  writeFileSync,
  closeSync,
  openSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  copyFileSync,
  symlinkSync,
  realpathSync,
  lstatSync,
  rmSync,
} from 'node:fs';
import {
  approval as checkApproval,
  repository,
  version,
  tag,
  candidate,
  head,
  tree,
  hash,
  refs,
  checkRefs,
  pinnedSteps,
  sourceSteps,
  sourcePackages,
  architectures,
  media,
  nativePattern,
  evidenceFiles,
  dmg,
  adapt,
  summary,
  plan,
} from './contract.mjs';
import { disposable } from './guard.mjs';

const tool = dirname(fileURLToPath(import.meta.url));
const [mode, ...args] = process.argv.slice(2);
const dry = mode === 'dry-run';
const verifying = mode === 'verify';
const building = verifying || mode === 'mac-unsigned';
const url = 'https://github.com/' + repository + '.git';
const api = 'repos/' + repository;
const txt = (file) => readFileSync(file, 'utf8');
const json = (file) => JSON.parse(txt(file));
const save = (file, data) =>
  writeFileSync(file, data, { flag: 'wx', mode: 0o600 });
const encode = (value) => JSON.stringify(value, null, 2) + '\n';
const baseEnv = {
  PATH: process.env.PATH,
  LANG: 'en_US.UTF-8',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_TERMINAL_PROMPT: '0',
  GIT_NO_REPLACE_OBJECTS: '1',
};
// Keep proxy configuration private and out of all build and signing children.
const readEnv = { ...baseEnv };
for (const key of ['HTTPS_PROXY', 'https_proxy', 'NO_PROXY', 'no_proxy']) {
  if (process.env[key]) readEnv[key] = process.env[key];
}
const exec = (file, argv, cwd = tool, extra = {}) =>
  execFileSync(file, argv, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 8 * 1024 * 1024,
    env:
      file === 'curl' ||
      (file === 'git' && ['clone', 'ls-remote'].includes(argv[0]))
        ? readEnv
        : baseEnv,
    ...extra,
  }).trim();
const git = (cwd, ...argv) => exec('git', argv, cwd);
const gh = (...argv) =>
  exec('gh', argv, tool, {
    env: {
      ...baseEnv,
      HOME: process.env.HOME,
      GH_HOST: 'github.com',
      GH_PROMPT_DISABLED: '1',
    },
  });
const publicGet = (endpoint, ...flags) =>
  exec('curl', [
    '-q',
    '-sS',
    '--proto',
    '=https',
    '--proto-redir',
    '=https',
    ...flags,
    'https://api.github.com/' + endpoint,
  ]);
let phase = 'arguments';
function remote(absent = true) {
  phase = 'remote identity';
  let releases = [];
  if (absent && !dry && mode !== 'mac-unsigned') {
    assert.equal(gh('api', api, '--jq', '.permissions.push'), 'true');
    releases = gh(
      'api',
      '--paginate',
      api + '/releases',
      '--jq',
      '.[].tag_name',
    ).split('\n');
    assert.equal(
      gh(
        'api',
        api + '/actions/workflows/release.yml/runs?per_page=100',
        '--jq',
        '[.workflow_runs[] | select(.status != "completed")] | length',
      ),
      '0',
    );
  } else if (absent) {
    assert.equal(JSON.parse(publicGet(api, '-f')).full_name, repository);
    assert.equal(
      publicGet(
        api + '/releases/tags/' + tag,
        '-o',
        '/dev/null',
        '-w',
        '%{http_code}',
      ),
      '404',
    );
  }
  checkRefs(git(tool, 'ls-remote', url, ...refs), releases);
}
function clean(src) {
  phase = 'immutable checkout';
  assert.equal(realpathSync(src), src);
  assert.equal(git(src, 'rev-parse', 'HEAD'), head);
  assert.equal(git(src, 'rev-parse', 'HEAD^{tree}'), tree);
  assert.equal(git(src, 'remote', 'get-url', 'origin'), url);
  assert.ok(!readdirSync(src).includes('electron-builder.env'));
  git(src, 'diff', '--exit-code', 'HEAD', '--');
  assert.equal(json(join(src, 'package.json')).version, version);
}
function checkout(src) {
  phase = 'fresh main clone';
  git(
    tool,
    'clone',
    '--no-checkout',
    '--single-branch',
    '--branch',
    'main',
    '--depth=1',
    url,
    src,
  );
  git(src, 'checkout', '--detach', head);
  clean(src);
}
const shells = [
  'private-capture-control.sh',
  'isolated-upgrade.sh',
  'verify-previous-documents.sh',
];
const nested = [
  'e2e-synthetic-first-run.mjs',
  'e2e-previous-release-documents.mjs',
];
function adapters(src, dir) {
  mkdirSync(dir);
  for (const name of [...shells, ...nested]) {
    const shell = shells.includes(name);
    const orig = join(src, 'scripts', shell ? 'macos' : '', name);
    save(join(dir, name), adapt(txt(orig), shell));
  }
  for (const name of ['contract.mjs', 'guard.mjs'])
    copyFileSync(join(tool, name), join(dir, name));
  for (const name of [
    'e2e-electron-launch.mjs',
    'e2e-code-window-recording-keys.mjs',
    'e2e-platform.mjs',
    'media-tool-paths.mjs',
  ])
    symlinkSync(join(src, 'scripts', name), join(dir, name));
  symlinkSync(join(src, 'node_modules'), join(dir, 'node_modules'));
  assert.equal(
    json(join(src, 'package.json')).devDependencies?.playwright,
    '1.61.1',
  );
  for (const nestedName of nested) {
    const text = txt(join(dir, nestedName));
    assert.ok(text.includes("from 'playwright'"));
    for (const [, relative] of text.matchAll(/from ['"](\.\/[^'"]+)['"]/g)) {
      const origin = relative === './guard.mjs' ? dir : join(src, 'scripts');
      assert.equal(realpathSync(join(dir, relative)), join(origin, relative));
    }
  }
  assert.equal(
    readlinkSync(join(dir, 'node_modules')),
    join(src, 'node_modules'),
  );
}
async function digest(file) {
  const stat = lstatSync(file);
  assert.ok(stat.isFile() && stat.size > 0 && realpathSync(file) === file);
  const sha = createHash('sha256');
  for await (const chunk of createReadStream(file)) sha.update(chunk);
  return sha.digest('hex');
}
async function inventory(root, runId, toolCommit, gates, create) {
  phase = 'evidence integrity';
  const dist = join(root, 'source/dist');
  const natives = readdirSync(dist).filter((name) => nativePattern.test(name));
  assert.equal(natives.length, 1);
  const files = [...architectures.map(dmg), media, ...natives];
  const inputs = {},
    assets = {},
    reports = {};
  for (const path of evidenceFiles)
    inputs[basename(path)] = await digest(join(root, path));
  const fixtures = json(join(root, 'release-capture-inputs/inputs.json'));
  for (const file of ['camera.y4m', 'microphone.wav', 'network.mp4'])
    assert.equal(inputs[file], fixtures[file]);
  for (const name of files) assets[name] = await digest(join(dist, name));
  for (const arch of architectures)
    reports[arch] = json(
      join(dist, 'mac-verification', 'final-' + arch + '.json'),
    );
  const manifest = encode(
    summary({ runId, toolCommit, gates, reports, assets, inputs }),
  );
  function check(name, data) {
    const file = join(dist, name);
    if (create) save(file, data);
    assert.equal(txt(file), data);
    files.push(name);
  }
  check('release-verification.json', manifest);
  const sums = [];
  for (const file of files)
    sums.push((await digest(join(dist, file))) + '  ' + file);
  check('SHA256SUMS.txt', sums.join('\n') + '\n');
  const cask = join(root, 'source/homebrew-tap/Casks/sportaglytics.rb');
  const notes = join(dist, 'release-notes.md');
  const seal = hash(
    encode([
      await digest(join(dist, 'SHA256SUMS.txt')),
      await digest(notes),
      await digest(cask),
    ]),
  );
  return { files, dist, notes, cask, seal };
}
function review(mode, commit) {
  phase = 'reviewed external tooling';
  assert.match(commit ?? '', /^[a-f0-9]{40}$/);
  assert.equal(git(tool, 'rev-parse', 'HEAD'), commit);
  const adr = '../../docs/adr/0091-independent-mac-verification.md';
  assert.equal(git(tool, 'status', '--porcelain', '--', '.', adr), '');
  git(
    tool,
    'ls-files',
    '--error-unmatch',
    adr,
    'release.mjs',
    'contract.mjs',
    'guard.mjs',
  );
  if (mode !== 'mac-unsigned')
    assert.match(txt(join(tool, adr)), /^## Status\s+Accepted\s*$/m);
}
function runBuild(root, src, steps, commit) {
  const gates = [];
  const env = {
    ...baseEnv,
    HOME: process.env.HOME,
    USER: process.env.USER,
    TMPDIR: root,
    RUNNER_TEMP: root,
    RELEASE_VERSION: version,
    EXPECTED_SHA: head,
    INCLUDE_WINDOWS: 'false',
  };
  function run(name, cmd, extra = {}, limit = 60) {
    phase = name;
    assert.equal(plan[gates.length], name);
    console.log('START', name);
    const fd = openSync(
      join(root, 'phase-' + gates.length + '.log'),
      'wx',
      0o600,
    );
    try {
      execFileSync('/bin/bash', ['-e', '-o', 'pipefail', '-c', cmd], {
        cwd: src,
        env: { ...env, ...extra },
        stdio: ['ignore', fd, fd, fd],
        timeout: limit * 60000,
      });
    } finally {
      closeSync(fd);
    }
    gates.push(name);
    console.log('PASS', name);
  }
  const finder =
    'swift scripts/macos/finder-defaults.swift "$RUNNER_TEMP/Finder.SCVideo" "$RUNNER_TEMP/Finder.CWcode2SC"';
  mkdirSync(join(root, 'Finder.SCVideo'));
  save(join(root, 'Finder.CWcode2SC'), '');
  run('finder-before', finder + ' > "$RUNNER_TEMP/finder-before"');
  const model = { E2E_LLAMA_MODEL: '.cache/testing/qwen-test.gguf' };
  const shell = (name) => 'bash "$RUNNER_TEMP/adapter/' + name + '"';
  const snapshot = () =>
    execFileSync('/bin/bash', ['-e', '-c', finder], { cwd: src, env });
  try {
    for (const name of sourceSteps) {
      const e2e = name === 'Run Electron E2E';
      run(name, steps.get(name), e2e ? model : {}, e2e ? 40 : 60);
    }
    for (const name of ['ffmpeg', 'ffprobe']) {
      const path = join(src, '.cache/media-tools/darwin-arm64', name);
      assert.ok(lstatSync(path).isFile());
    }
    assert.equal(
      json(join(src, 'node_modules/playwright/package.json')).version,
      '1.61.1',
    );
    run('unsigned-control', shell(shells[0]), {}, 12);
    clean(src);
    remote();
    if (!verifying) return;
    review(mode, commit);
    const profile = process.env.APPLE_KEYCHAIN_PROFILE;
    assert.ok(profile?.trim(), 'Existing notary profile required');
    const identity = exec(
      '/usr/bin/security',
      ['find-identity', '-v', '-p', 'codesigning'],
      src,
      { env },
    );
    assert.equal(
      identity
        .split('\n')
        .filter((s) => s.includes('"Developer ID Application:')).length,
      1,
    );
    for (const arch of ['x64', 'arm64']) {
      clean(src);
      remote();
      run(
        'sign-' + arch,
        'pnpm exec electron-builder --mac --' +
          arch +
          ' --publish never -c.forceCodeSigning=true -c.mac.notarize=true -c.afterPack=./scripts/macos/standard-after-pack.mjs',
        { APPLE_KEYCHAIN_PROFILE: profile },
        45,
      );
    }
    for (const arch of architectures)
      run(
        'verify-' + arch,
        'node scripts/macos/verify-dmg.mjs dist/' +
          dmg(arch) +
          ' ' +
          arch +
          ' dist/mac-verification/final-' +
          arch +
          '.json',
      );
    run(
      'signed-arm64-e2e',
      'node scripts/macos/signed-dmg-e2e.mjs --report-signed-phases',
      { ...model, RELEASE_CAPTURE_INPUTS: 'reuse' },
      45,
    );
    run('upgrade-027', shell(shells[1]), {}, 12);
    run('upgrade-031', shell(shells[2]), {}, 8);
  } finally {
    const before = readFileSync(join(root, 'finder-before'));
    assert.ok(before.length && snapshot().equals(before), 'Finder changed');
  }
  run(
    'finder-after',
    finder +
      ' > "$RUNNER_TEMP/finder-after" && cmp "$RUNNER_TEMP/finder-before" "$RUNNER_TEMP/finder-after"',
  );
  for (const name of sourcePackages) run(name, steps.get(name));
  run('release-notes', 'node scripts/desktop-release-notes.mjs');
  run('render-cask', 'node scripts/macos/write-cask.mjs');
  return gates;
}

function ghJson(endpoint) {
  return JSON.parse(gh('api', endpoint));
}
async function readBack(root, verified) {
  phase = 'public release readback';
  const release = ghJson(api + '/releases/tags/' + tag);
  assert.equal(release.tag_name, tag);
  assert.ok(!release.draft && !release.prerelease);
  assert.equal(ghJson(api + '/releases/latest').id, release.id);
  assert.deepEqual(
    release.assets.map((a) => a.name).sort(),
    [...verified.files].sort(),
  );
  const readback = mkdtempSync(join(root, 'readback-'));
  for (const name of verified.files) {
    const asset = release.assets.find((a) => a.name === name);
    assert.equal(asset.state, 'uploaded');
    assert.equal(
      asset.browser_download_url,
      'https://github.com/' +
        repository +
        '/releases/download/' +
        tag +
        '/' +
        name,
    );
    const copy = join(readback, name);
    exec('curl', [
      '-q',
      '-fsSL',
      '--proto',
      '=https',
      '--proto-redir',
      '=https',
      '-o',
      copy,
      asset.browser_download_url,
    ]);
    assert.equal(await digest(copy), await digest(join(verified.dist, name)));
  }
  console.log('PASS public release and all downloaded bytes');
}
function tap(verified, update) {
  phase = 'tap readback';
  const repo = 'repos/Kou-ISK/homebrew-tap';
  const endpoint = repo + '/contents/Casks/sportaglytics.rb';
  const file = ghJson(endpoint);
  const content = readFileSync(verified.cask).toString('base64');
  const decode = (file) => Buffer.from(file.content, 'base64').toString('utf8');
  if (update && decode(file) !== txt(verified.cask)) {
    assert.match(decode(file), /^  version "0\.41\.3"$/m);
    assert.equal(
      ghJson(repo + '/actions/workflows').total_count,
      0,
      'Review tap automation first',
    );
    exec('gh', ['api', '--method', 'PUT', endpoint, '--input', '-'], tool, {
      env: {
        ...baseEnv,
        HOME: process.env.HOME,
        GH_HOST: 'github.com',
        GH_PROMPT_DISABLED: '1',
      },
      input: JSON.stringify({
        message: 'chore(cask): update sportaglytics to ' + tag,
        content,
        sha: file.sha,
      }),
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  }
  assert.equal(decode(ghJson(endpoint)), txt(verified.cask));
  console.log('PASS remote tap content, version and both SHA-256 values');
}
async function main() {
  process.umask(0o077);
  checkApproval(mode, args);
  const [commit, , oldId, approvedSeal] = args;
  let root;
  const runId = oldId ?? randomUUID();
  if (dry)
    root = realpathSync(mkdtempSync(join(tmpdir(), 'sportaglytics-plan-')));
  else {
    review(mode, commit);
    phase = 'isolated Mac';
    assert.equal(process.version, 'v22.12.0');
    assert.ok(
      !process.env.CSC_LINK &&
        !process.env.CSC_KEY_PASSWORD &&
        !process.env.NODE_OPTIONS,
    );
    const home = disposable();
    const base = join(home, '.sportaglytics-release');
    if (building) mkdirSync(base, { recursive: true });
    assert.equal(realpathSync(base), base);
    assert.equal(lstatSync(base).mode & 0o777, 0o700);
    assert.match(runId, /^[a-f0-9-]{36}$/);
    root = join(base, runId);
    if (building) {
      mkdirSync(root);
      save(join(root, 'run-id'), runId);
      console.log('Private run', runId);
      assert.equal(
        exec('pnpm', ['--version'], tool, { env: { ...baseEnv, HOME: home } }),
        '9.1.0',
      );
      assert.match(exec('python3', ['--version']), /^Python 3\.12\./);
    }
    assert.equal(realpathSync(root), root);
    assert.equal(lstatSync(root).mode & 0o777, 0o700);
    assert.equal(txt(join(root, 'run-id')), runId);
  }
  const src = join(root, 'source');
  if (building || dry) {
    try {
      remote();
      checkout(src);
      const steps = pinnedSteps(
        txt(join(src, '.github/workflows/release.yml')),
      );
      adapters(src, join(root, 'adapter'));
      if (dry) {
        remote();
        console.log(
          encode({
            mode,
            head,
            tree,
            tag,
            candidate,
            plan,
            publicReleaseAbsent: true,
            omitted:
              'No draft visibility, environment proof, build, tests, signing, upload or tap update',
          }),
        );
        return;
      }
      const gates = runBuild(root, src, steps, commit);
      if (!verifying) {
        console.log(
          'PASS unsigned control and Finder comparison only. No publication evidence.',
        );
        return;
      }
      clean(src);
      remote();
      const verified = await inventory(root, runId, commit, gates, true);
      save(
        join(root, 'complete.json'),
        encode({ gates, commit, runId, seal: verified.seal }),
      );
      console.log(
        'PASS verified bytes pending separate review',
        runId,
        verified.seal,
      );
    } finally {
      if (dry) rmSync(root, { recursive: true, force: true });
    }
    return;
  }
  clean(src);
  const completed = json(join(root, 'complete.json'));
  assert.equal(completed.commit, commit);
  assert.equal(completed.runId, runId);
  assert.match(approvedSeal, /^[a-f0-9]{64}$/);
  assert.equal(completed.seal, approvedSeal);
  const verified = await inventory(root, runId, commit, completed.gates, false);
  assert.equal(verified.seal, approvedSeal);
  remote(mode === 'publish');
  if (mode === 'publish') {
    phase = 'manual publication';
    // Create only. Do not retry automatically, edit a release, or move a tag.
    gh(
      'release',
      'create',
      tag,
      '--repo',
      repository,
      '--verify-tag',
      '--title',
      tag + ' (macOS)',
      '--generate-notes',
      '--notes-file',
      verified.notes,
      ...verified.files.map((file) => join(verified.dist, file)),
    );
  }
  await readBack(root, verified);
  if (mode !== 'publish') tap(verified, mode === 'tap');
}
main().catch((error) => {
  // Child output may contain private paths or diagnostics.
  console.error(
    'STOP',
    phase,
    Number.isInteger(error.status)
      ? 'exit ' + error.status
      : 'validation failed',
  );
  process.exitCode = 1;
});
