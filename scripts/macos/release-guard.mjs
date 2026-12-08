import { execFileSync, spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';

const validVersion = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/;

function isCandidateTag(version, name) {
  const prefix = `v${version}-rc.`;
  return typeof name === 'string' && name.startsWith(prefix) &&
    /^[1-9]\d*$/.test(name.slice(prefix.length));
}

export function validateReleaseIdentity({
  version,
  inputVersion,
  head,
  expectedHead,
  main,
  stableTag,
  candidateTag,
  candidateHead,
  publish,
  event,
  ref,
}) {
  if (!validVersion.test(version) || version !== inputVersion)
    throw Error('Release version mismatch');
  if (
    !/^[a-f0-9]{40}$/.test(expectedHead) ||
    [head, main, candidateHead].some((value) => value !== expectedHead)
  )
    throw Error(
      'Release must match the exact main HEAD and immutable candidate tag',
    );
  if (event !== 'workflow_dispatch' || ref !== 'refs/heads/main')
    throw Error('Run this workflow explicitly on main');
  if (!isCandidateTag(version, candidateTag))
    throw Error('Provide a matching vX.Y.Z-rc.N tag');
  if (publish !== true && publish !== false)
    throw Error('Specify whether to publish');
  if (publish && stableTag !== expectedHead)
    throw Error('Publication needs a stable tag at the tested candidate commit');
  if (!publish && stableTag !== null)
    throw Error('Create the stable tag only after candidate verification');
}
if (process.argv[1]?.endsWith('/release-guard.mjs')) {
  const git = (...args) =>
    execFileSync('git', args, { encoding: 'utf8' }).trim();
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  // Validate before constructing a Git revision from the version.
  if (!validVersion.test(version)) throw Error('Invalid release version');
  const candidateTag = process.env.RELEASE_CANDIDATE_TAG;
  if (!isCandidateTag(version, candidateTag))
    throw Error('Invalid release candidate tag');
  const publishInput = process.env.RELEASE_PUBLISH;
  if (!['true', 'false'].includes(publishInput))
    throw Error('Specify whether to publish');
  const stableRef = `refs/tags/v${version}`;
  const stable = spawnSync('git', ['show-ref', '--verify', '--quiet', stableRef]);
  if (stable.error || ![0, 1].includes(stable.status))
    throw Error('Could not read stable tag state');
  validateReleaseIdentity({
    version,
    inputVersion: process.env.RELEASE_VERSION,
    expectedHead: process.env.EXPECTED_SHA,
    head: git('rev-parse', 'HEAD'),
    main: git('rev-parse', 'origin/main'),
    stableTag: stable.status === 0 ? git('rev-parse', `${stableRef}^{commit}`) : null,
    candidateTag,
    candidateHead: git('rev-parse', `refs/tags/${candidateTag}^{commit}`),
    publish: publishInput === 'true',
    event: process.env.GITHUB_EVENT_NAME,
    ref: process.env.GITHUB_REF,
  });
  if (process.env.GITHUB_SHA !== git('rev-parse', 'HEAD'))
    throw Error('Workflow and checkout revision differ');
  const releases = execFileSync(
    'gh',
    [
      'api',
      '--paginate',
      `repos/${process.env.GITHUB_REPOSITORY}/releases`,
      '--jq',
      '.[].tag_name',
    ],
    { encoding: 'utf8' },
  );
  if (releases.trim().split('\n').includes(`v${version}`))
    throw Error('This release already exists; use a new version');
  console.log(
    `Release identity verified: ${candidateTag}, publish=${publishInput}, at ${process.env.EXPECTED_SHA}`,
  );
}
