import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const validVersion = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/;

function isCandidateTag(version, name) {
  const prefix = `v${version}-rc.`;
  return typeof name === 'string' && name.startsWith(prefix) &&
    /^[1-9]\d*$/.test(name.slice(prefix.length));
}

// A checkout may retain a tag that has since been deleted from the remote.
export function remoteReleaseRefs(output, candidateTag, version) {
  const refs = new Map(output.trim().split('\n').filter(Boolean).map(line => {
    const [sha, name] = line.split('\t');
    if (!/^[a-f0-9]{40}$/.test(sha) || !name) throw Error('Invalid remote ref');
    return [name, sha];
  }));
  const commit = name => refs.get(name + '^{}') ?? refs.get(name) ?? null;
  return {
    main: refs.get('refs/heads/main') ?? null,
    candidateHead: commit('refs/tags/' + candidateTag),
    stableTag: commit('refs/tags/v' + version),
  };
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
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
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
  const candidateRef = `refs/tags/${candidateTag}`;
  const remote = git('ls-remote', 'origin', 'refs/heads/main',
    stableRef, stableRef + '^{}', candidateRef, candidateRef + '^{}');
  validateReleaseIdentity({
    ...remoteReleaseRefs(remote, candidateTag, version),
    version,
    inputVersion: process.env.RELEASE_VERSION,
    expectedHead: process.env.EXPECTED_SHA,
    head: git('rev-parse', 'HEAD'),
    candidateTag,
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
