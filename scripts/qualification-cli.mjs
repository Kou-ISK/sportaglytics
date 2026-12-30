// Offline exercise only. The release workflow has no cross-run dispatch.
import { execFileSync } from 'node:child_process';
import { appendFile, readFile, mkdtemp, rm, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import {
  validateReleaseIdentity,
  remoteReleaseRefs,
} from './macos/release-guard.mjs';
import { desktopReleaseNotes } from './desktop-release-notes.mjs';
import {
  inventory,
  retainBytes,
  verifyBytes,
} from './qualified-release-bytes.mjs';
import {
  checkInputs,
  filesFor,
  pin,
  verifyPhases,
} from './qualified-release-attempt.mjs';
import {
  repository,
  gh,
  findRelease,
  trustedQualification,
  restore,
  latestRelease,
  publicBytes,
} from './qualification-github.mjs';

const env = process.env;
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const text = (path) => readFile(path, 'utf8');
const json = async (path) => JSON.parse(await text(path));
const check = (ok, label) => {
  if (!ok) throw Error(label);
};

async function identity() {
  const { version } = await json('package.json');
  const candidateTag = env.RELEASE_CANDIDATE_TAG;
  const head = git('rev-parse', 'HEAD');
  const ref = env.GITHUB_REF;
  const publish = env.RELEASE_PUBLISH === 'true';
  check(
    env.GITHUB_REPOSITORY === repository &&
      env.GITHUB_SHA === head &&
      env.GITHUB_WORKFLOW_REF ===
        repository + '/.github/workflows/release.yml@refs/heads/main' &&
      env.GITHUB_WORKFLOW_SHA === head,
    'workflow checkout',
  );
  const remote = git('ls-remote', 'origin', 'refs/heads/main', 'refs/tags/v*');
  const context = {
    ...checkInputs(env),
    candidateRef: remote
      .split('\n')
      .find((line) => line.endsWith('\trefs/tags/' + candidateTag))
      ?.split('\t')[0],
    ...remoteReleaseRefs(remote, candidateTag, version),
    repository,
    version,
    inputVersion: env.RELEASE_VERSION,
    candidateTag,
    head,
    ref,
    tree: git('rev-parse', 'HEAD^{tree}'),
    event: env.GITHUB_EVENT_NAME,
    expectedHead: env.EXPECTED_SHA,
    publish,
  };
  validateReleaseIdentity(context);
  if (env.HANDOFF !== 'standard') checkVersionOrder(remote, version);
  return context;
}

export function checkVersionOrder(remote, version) {
  for (const line of remote.split('\n')) {
    const tag = line.match(/\trefs\/tags\/v(\d+\.\d+\.\d+)$/)?.[1];
    if (tag && tag !== version)
      check(earlier(tag, version), 'newer version exists');
  }
}

async function retain(context) {
  check(env.HANDOFF === 'qualify', 'qualification mode');
  const { candidateTag, runId, attempt, head } = context;
  const root = await mkdtemp(join(tmpdir(), 'qualified-'));
  const destination = join(root, 'files');
  const log = (name) => text(join(env.RUNNER_TEMP, name + '.log'));
  try {
    verifyPhases(await log('source-phases'), await log('signed-phases'));
    const native = JSON.parse(await log('native-sources'));
    const summary = await json('dist/release-verification.json');
    const receiptDigest = await retainBytes({
      dist: 'dist',
      destination,
      context: {
        ...context,
        assets: summary.assets,
        nativeManifestSha256: native.nativeManifestSHA256,
        nativeArchiveSha256: native.sha256,
      },
      macReports: {
        arm64: await json('dist/mac-verification/final-arm64.json'),
        x64: await json('dist/mac-verification/final-x64.json'),
      },
      windows: await json('dist/windows-release.json'),
    });
    const staged = await readdir(destination);
    const allowed = [
      ...inventory(context.version, staged),
      'qualified-bytes.json',
    ];
    check(
      staged.length === allowed.length &&
        allowed.every((name) => staged.includes(name)),
      'staged set',
    );
    const incoming = {
      id: Number(env.EVIDENCE_ID),
      digest: 'sha256:' + env.EVIDENCE_DIGEST,
    };
    check(!findRelease(candidateTag, false), 'existing candidate draft');
    check(
      (await identity()).candidateRef === context.candidateRef,
      'candidate ref changed',
    );
    gh(
      'release',
      'create',
      candidateTag,
      '--repo',
      repository,
      '--verify-tag',
      '--draft',
      '--target',
      head,
      '--title',
      'Qualification ' + runId + '.' + attempt,
      '--notes',
      'Internal handoff only. Do not publish this draft.',
      ...allowed.map((name) => join(destination, name)),
    );
    const draft = findRelease(candidateTag);
    const files = filesFor(draft, context, true);
    check(
      files.at(-1).digest === 'sha256:' + receiptDigest,
      'retained receipt',
    );
    const receipt = await json(join(destination, 'qualified-bytes.json'));
    for (const file of files.slice(0, -1))
      check(
        file.digest === 'sha256:' + receipt.hashes[file.name],
        'retained file',
      );
    const anchor = pin(context, draft, incoming);
    await appendFile(env.GITHUB_OUTPUT, 'pin=' + anchor + '\n');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

export function checkCask(current, version, replacement) {
  const prior = current.match(/^  version "(\d+\.\d+\.\d+)"$/m)?.[1];
  check(prior, 'unknown Cask version');
  if (prior === version) {
    check(current === replacement, 'same version differs');
    return;
  }
  check(earlier(prior, version), 'Cask downgrade');
}

function earlier(prior, version) {
  const before = prior.split('.').map(BigInt),
    after = version.split('.').map(BigInt);
  const i = before.findIndex((n, j) => n !== after[j]);
  return i >= 0 && before[i] < after[i];
}

async function promote(context, phase) {
  check(
    ['inspect', 'promote', 'tap-only'].includes(env.HANDOFF),
    'promotion mode',
  );
  const proof = await trustedQualification(context);
  const tag = 'v' + context.version;
  if (phase === 'tap') {
    check(context.publish, 'tap requires publication');
    const published = latestRelease(context);
    const { writeVerifiedCask } = await import('./macos/verified-cask.mjs');
    const files = filesFor(published, context, false);
    const source = filesFor(proof.draft, context, true);
    check(
      files.every(
        (file, i) =>
          file.name === source[i].name &&
          file.digest === source[i].digest &&
          file.size === source[i].size,
      ),
      'published assets changed',
    );
    await writeVerifiedCask(context.version, files, checkCask);
    return;
  }
  const { root, directory, names } = await restore(context, proof);
  try {
    if (env.HANDOFF === 'inspect') {
      execFileSync(process.execPath, ['scripts/macos/release-guard.mjs'], {
        stdio: 'inherit',
      });
      console.log(
        'Qualification metadata and retained bytes checked before stable tag',
      );
      return;
    }
    if (env.HANDOFF === 'promote') {
      execFileSync(process.execPath, ['scripts/macos/release-guard.mjs'], {
        stdio: 'inherit',
      });
      const summary = await json(join(directory, 'release-verification.json'));
      const notes = desktopReleaseNotes({
        includeWindows: true,
        version: context.version,
        changelog: await text('CHANGELOG.md'),
        installerSignatureStatus: summary.windows.installerSignatureStatus,
      });
      const refreshed = await trustedQualification(await identity());
      check(
        refreshed.receiptDigest === proof.receiptDigest,
        'qualification changed',
      );
      await verifyBytes({
        context,
        directory,
        receiptDigest: proof.receiptDigest,
      });
      check(!findRelease(tag, false), 'existing stable release');
      gh(
        'release',
        'create',
        tag,
        '--repo',
        repository,
        '--verify-tag',
        '--title',
        tag + ' (macOS / Windows)',
        '--generate-notes',
        '--notes',
        notes,
        ...names.map((n) => join(directory, n)),
      );
    }
    check(
      (await identity()).candidateRef === context.candidateRef,
      'candidate ref changed',
    );
    await publicBytes(
      latestRelease(context),
      context,
      proof,
      join(root, 'public'),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (
    globalThis[Symbol.for('qualification.mock')] !== true ||
    env.GITHUB_ACTIONS ||
    env.GH_TOKEN ||
    env.GITHUB_TOKEN
  )
    throw Error('Offline transport required');
  const phase = process.argv[2];
  try {
    const context = await identity();
    if (phase === 'retain') await retain(context);
    else if (phase === 'promote' || phase === 'tap')
      await promote(context, phase);
    else
      check(
        phase === 'validate' && ['standard', 'qualify'].includes(env.HANDOFF),
        'step',
      );
  } catch (error) {
    // Child errors can include redirect URLs, local paths or GitHub payloads.
    const reason = /^(Qualification|Candidate bytes): [A-Za-z /]+$/.test(
      error.message,
    )
      ? error.message
      : 'identity, gate or transfer check failed';
    console.error('Release handoff stopped:', reason);
    process.exitCode = 1;
  }
}
