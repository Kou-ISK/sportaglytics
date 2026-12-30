// One stable-tag workflow attempt. No upload, draft or cross-run restore.
// The guard checks current remote refs again at each boundary.
import { execFileSync } from 'node:child_process';
import { appendFile, readFile, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { publicationBytes } from './qualified-release-bytes.mjs';
import { filesFor, verifyPhases } from './qualified-release-attempt.mjs';
import {
  latestRelease,
  downloadFiles,
  repository,
} from './qualification-github.mjs';
import { remoteReleaseRefs } from './macos/release-guard.mjs';

const env = process.env;
const git = (...args) =>
  execFileSync('git', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
const text = (p) => readFile(p, 'utf8');
const json = async (p) => JSON.parse(await text(p));
function requireMatch(condition) {
  if (!condition) throw Error('Unverified release');
}
async function verify(phase) {
  requireMatch(
    ['bind', 'confirm', 'verify-public'].includes(phase) &&
      env.RELEASE_PUBLISH === 'true' &&
      env.WINDOWS_RESULT === 'success' &&
      env.GITHUB_REPOSITORY === repository &&
      env.GITHUB_WORKFLOW_REF ===
        repository + '/.github/workflows/release.yml@refs/heads/main' &&
      env.GITHUB_WORKFLOW_SHA === env.GITHUB_SHA &&
      env.GITHUB_SHA === git('rev-parse', 'HEAD'),
  );
  const { version } = await json('package.json');
  const candidateTag = env.RELEASE_CANDIDATE_TAG;
  const refs = git('ls-remote', 'origin', 'refs/heads/main', 'refs/tags/v*');
  const native = await json(join(env.RUNNER_TEMP, 'native-sources.log'));
  const context = {
    ...remoteReleaseRefs(refs, candidateTag, version),
    version,
    candidateTag,
    repository,
    head: env.GITHUB_SHA,
    tree: git('rev-parse', 'HEAD^{tree}'),
    event: env.GITHUB_EVENT_NAME,
    ref: env.GITHUB_REF,
    expectedHead: env.EXPECTED_SHA,
    inputVersion: env.RELEASE_VERSION,
    runId: env.GITHUB_RUN_ID,
    attempt: env.GITHUB_RUN_ATTEMPT,
    assets: (await json('dist/release-verification.json')).assets,
    nativeManifestSha256: native.nativeManifestSHA256,
    nativeArchiveSha256: native.sha256,
  };
  verifyPhases(
    await text(join(env.RUNNER_TEMP, 'source-phases.log')),
    await text(join(env.RUNNER_TEMP, 'signed-phases.log')),
  );
  const { receiptDigest, hashes } = await publicationBytes({
    context,
    dist: 'dist',
    macReports: {
      arm64: await json('dist/mac-verification/final-arm64.json'),
      x64: await json('dist/mac-verification/final-x64.json'),
    },
    windows: await json('dist/windows-release.json'),
  });
  if (phase === 'bind') {
    await appendFile(env.GITHUB_OUTPUT, 'receipt=' + receiptDigest + '\n');
    return;
  }
  requireMatch(receiptDigest === env.EXPECTED_RECEIPT);
  if (phase === 'confirm') return;
  const files = filesFor(latestRelease(context), context, false);
  requireMatch(files.every((f) => f.digest === 'sha256:' + hashes[f.name]));
  const dir = await mkdtemp(join(env.RUNNER_TEMP, 'public-check-'));
  try {
    await downloadFiles(files, join(dir, 'assets'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
try {
  await verify(process.argv[2]);
} catch {
  console.error(
    'Desktop publication stopped. Unable to verify the current attempt and all eight files.',
  );
  process.exitCode = 1;
}
