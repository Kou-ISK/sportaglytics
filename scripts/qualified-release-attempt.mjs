// Qualification-only workflow contract. Never consume these records
// from a downloaded bundle. The caller must independently obtain the trusted
// run attempt, its full job list, the reviewed plan and the artifact metadata.
import { createHash } from 'node:crypto';

import { isDeepStrictEqual } from 'node:util';
import { scenarios } from './e2e-scenarios.mjs';
import { inventory } from './qualified-release-bytes.mjs';

const gates = {
  'windows / Windows media and desktop': [
    'Run actions/checkout@v4',
    'Run actions/setup-python@v5',
    'Run actions/setup-node@v4',
    'Run pnpm/action-setup@v4',
    'Run pnpm install --frozen-lockfile',
    'Run msys2/setup-msys2@v2',
    'Run actions/cache@v4',
    'Build verified Windows media tools',
    'Save verified media tools',
    'Verify CPU H.264 MP4 without a GPU',
    'Run actions/cache@v4',
    'Build self-contained Windows AI runtime',
    'Verify native runtime dependencies',
    'Save verified AI runtime',
    'Prepare Japanese font',
    'Verify measured export text with bundled fonts',
    'Prepare test-only AI model',
    'Windows quality gates',
    'Windows Electron E2E',
    'Verify Return and Space in two playlist windows',
    'Windows installer',
    'Installed Windows desktop E2E',
    'Upload Windows screenshots',
    'Stage media build identity',
    'Upload Windows installer',
  ],
  release: [
    'Checkout exact workflow commit',
    'Setup Python for public sample extraction',
    'Setup Node.js',
    'Validate new release and exact main HEAD',
    'Snapshot existing Finder defaults on the disposable runner',
    'Setup pnpm',
    'Get pnpm store directory',
    'Setup pnpm cache',
    'Install dependencies',
    'Download Windows candidate from this run',
    'Verify exact Windows release identity',
    'Security audit',
    'Quality gates',
    'Build Storybook',
    'Build React app',
    'Build Electron TypeScript',
    'Bundle and verify preload',
    'Build verified media tools',
    'Prepare and pin the dedicated upgrade audio pair',
    'Build and verify Apple playback runtime',
    'Run Electron E2E',
    'Exercise the unsigned control with the same capture inputs',
    'Recheck reviewed main and candidate before signing',
    'Package signed and notarized macOS DMGs',
    'Verify actual apps inside the final DMGs',
    'Exercise the signed arm64 DMG',
    'Upgrade from the pinned public 0.27.0 image on the same runner',
    'Reopen public 0.31.0 timeline sets and manual keys in the signed replacement',
    'Verify Finder defaults after the isolated upgrade',
    'Record non-secret image and input hashes',
    'Package macOS corresponding media sources',
    'Package native playback corresponding sources',
    'Package Windows corresponding media sources',
    'Summarize verified release identity for public retention',
    'Record exact release checksums',
    'Confirm validated images still belong to the current remote refs',
    'Bind the eight desktop assets to this publication attempt',
    'Preserve verified candidate and evidence',
  ],
};
const requireValue = (ok, name) => {
  if (!ok) throw Error('Qualification: ' + name);
};
const success = (step) =>
  step.status === 'completed' && step.conclusion === 'success';

const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const positive = (n) => Number.isSafeInteger(n) && n > 0;
const plan = ['source-scenario', 'scenario'].flatMap((kind) =>
  scenarios.flatMap((name) => [
    'START ' + kind + ' ' + name,
    'PASS ' + kind + ' ' + name,
  ]),
);
export function verifyPhases(source, signed) {
  const records = (log) =>
    log
      .split(/\r?\n/)
      .filter((line) =>
        /^(?:START|FAIL|PASS) (?:source-)?scenario(?: |$)/.test(line),
      );
  requireValue(
    scenarios.length === 44 &&
      isDeepStrictEqual(records(source), plan.slice(0, 88)) &&
      isDeepStrictEqual(records(signed), plan.slice(88)),
    'source and signed operations',
  );
}
export function checkInputs(env) {
  const {
    HANDOFF: mode,
    QUALIFIED_RUN: from,
    INCLUDE_WINDOWS: win,
    RELEASE_PUBLISH: publish,
    WINDOWS_RESULT: result,
  } = env;
  const promote = mode === 'promote' || mode === 'tap-only';
  requireValue(
    env.ALLOW_PUBLIC_ARTIFACTS === (mode === 'qualify' ? 'true' : 'false'),
    'retention consent',
  );
  requireValue(
    ['true', 'false'].includes(win) && ['true', 'false'].includes(publish),
    'boolean input',
  );
  if (promote || mode === 'inspect') {
    requireValue(
      publish === String(promote) &&
        win === 'true' &&
        /^[1-9]\d{0,15}\.[1-9]\d{0,6}$/.test(from),
      'pinned qualification',
    );
    const [runId, attempt] = from.split('.');
    requireValue(
      positive(Number(runId)) && Number(runId) < Number(env.GITHUB_RUN_ID),
      'prior qualification',
    );
    return { runId, attempt };
  }
  requireValue(
    from === '' &&
      (mode === 'standard' ||
        (mode === 'qualify' && win === 'true' && publish === 'false')),
    'mode',
  );
  requireValue(
    win === 'true' && (mode === 'qualify' || publish === 'true')
      ? result === 'success'
      : result === 'skipped',
    'Windows gate',
  );
  return { runId: env.GITHUB_RUN_ID, attempt: env.GITHUB_RUN_ATTEMPT };
}

export function filesFor(release, context, draft) {
  const { version, candidateTag } = context;
  requireValue(
    positive(release.id) &&
      release.draft === draft &&
      release.prerelease === false &&
      release.tag_name === (draft ? candidateTag : 'v' + version),
    'release type',
  );
  const names = inventory(
    version,
    release.assets.map((x) => x.name),
  );
  if (draft) names.push('qualified-bytes.json');
  const assets = release.assets;
  requireValue(
    assets.length === names.length &&
      new Set(assets.map((a) => a.id)).size === names.length,
    'asset count',
  );
  return names.map((name) => {
    const a = assets.find((asset) => asset.name === name);
    requireValue(
      a &&
        positive(a.id) &&
        positive(a.size) &&
        a.size < 2147483648 &&
        a.state === 'uploaded' &&
        /^sha256:[a-f0-9]{64}$/.test(a.digest),
      'asset identity',
    );
    return { name, id: a.id, size: a.size, digest: a.digest };
  });
}

// Job names are immutable GitHub run metadata. Include both the checked
// draft inventory and the independent retention artifact ID and digest.
export function pin(context, draft, artifact) {
  const { runId, attempt, head, tree, candidateTag } = context;
  requireValue(
    typeof context.candidateRef === 'string' &&
      /^[0-9a-f]{40}$/.test(context.candidateRef),
    'candidate ref',
  );
  const files = filesFor(draft, context, true);
  requireValue(
    positive(artifact.id) && /^sha256:[a-f0-9]{64}$/.test(artifact.digest),
    'retention artifact',
  );
  return sha(
    JSON.stringify([
      runId,
      attempt,
      head,
      tree,
      candidateTag,
      context.candidateRef,
      plan,
      artifact.id,
      artifact.digest,
      draft.id,
      files,
    ]),
  );
}

const skipped = new Set([
  'Reject a Windows artifact in a private diagnostic',
  'Recheck identity before publication',
  'Create new verified desktop release',
  'Checkout Homebrew Tap using its existing token',
  'Update Homebrew Tap after publication',
]);
export function verifyAttempt({ context, run, jobs, artifact, draft }) {
  const { runId, attempt, head, repository } = context;
  requireValue(
    success(run) &&
      String(run.id) === runId &&
      String(run.run_attempt) === attempt &&
      run.path === '.github/workflows/release.yml' &&
      run.workflow_id === 207232056 &&
      run.repository?.id === 672263689 &&
      run.repository.full_name === 'Kou-ISK/sportaglytics' &&
      repository === run.repository.full_name &&
      run.head_repository?.id === run.repository.id &&
      run.event === 'workflow_dispatch' &&
      run.head_branch === 'main' &&
      run.head_sha === head,
    'workflow identity or conclusion',
  );
  const seal = 'Qualified ' + pin(context, draft, artifact);
  requireValue(
    jobs.length === 4 &&
      new Set(jobs.map((j) => j.id)).size === jobs.length &&
      jobs.every(
        (job) =>
          job.run_id === run.id &&
          job.run_attempt === run.run_attempt &&
          job.head_sha === head &&
          positive(job.id),
      ) &&
      jobs.some(
        (j) =>
          j.name === 'promotion' &&
          j.conclusion === 'skipped' &&
          j.status === 'completed',
      ),
    'job set or identity',
  );
  for (const [name, required] of Object.entries({
    ...gates,
    [seal]: ['Confirm qualification digest'],
  })) {
    const job = jobs.find((j) => j.name === name);
    requireValue(job && success(job), 'job conclusion or qualification digest');
    const observed = [];
    for (const step of job.steps) {
      if (name === 'release' && skipped.has(step.name)) {
        requireValue(step.conclusion === 'skipped', 'unexpected publication');
        continue;
      }
      requireValue(success(step), 'incomplete gate');
      if (
        step.name !== 'Set up job' &&
        step.name !== 'Complete job' &&
        !step.name.startsWith('Post ')
      )
        observed.push(step.name);
    }
    requireValue(isDeepStrictEqual(observed, required), 'job step inventory');
  }
  const created = Date.parse(artifact.created_at);
  requireValue(
    artifact.expired === false &&
      created >= Date.parse(run.run_started_at) &&
      created <= Date.parse(run.updated_at) &&
      created <= Date.now() &&
      Date.now() - created < 90 * 86400000 &&
      Date.parse(artifact.expires_at) > Date.now() &&
      artifact.workflow_run?.id === run.id &&
      artifact.workflow_run.head_sha === head &&
      artifact.workflow_run.repository_id === run.repository.id &&
      artifact.workflow_run.head_repository_id === run.repository.id &&
      artifact.workflow_run.head_branch === 'main' &&
      artifact.name === 'qualified-' + head + '-' + runId + '-' + attempt,
    'retention identity or expiration',
  );
  return filesFor(draft, context, true).at(-1).digest.slice(7);
}
