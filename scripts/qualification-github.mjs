// No caller-controlled URLs, archive extraction, credentials on redirects,
// or remote names used to construct local paths. All repository reads for
// public Actions metadata are anonymous and scoped to the fixed repository.
import { execFileSync, spawn } from 'node:child_process';
import { mkdir, mkdtemp, open, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { filesFor, verifyAttempt } from './qualified-release-attempt.mjs';
import { verifyBytes } from './qualified-release-bytes.mjs';

export const repository = 'Kou-ISK/sportaglytics';
const ensure = (ok, label) => {
  if (!ok) throw Error('Release handoff: ' + label);
};
export const gh = (...args) =>
  execFileSync('gh', args, {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
const api = (path) => JSON.parse(gh('api', 'repos/' + repository + '/' + path));
export function findRelease(tag, required = true) {
  const matches = gh(
    'api',
    '--paginate',
    'repos/' + repository + '/releases?per_page=100',
    '--jq',
    '.[]|[.id,.tag_name]|@json',
  )
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
    .filter(([, name]) => name === tag);
  if (!required && !matches.length) return;
  ensure(
    matches.length === 1 &&
      Number.isSafeInteger(matches[0][0]) &&
      matches[0][0] > 0,
    'unique release',
  );
  const release = api('releases/' + matches[0][0]);
  ensure(
    release.id === matches[0][0] && release.tag_name === tag,
    'release identity',
  );
  return release;
}
async function metadata(suffix) {
  const response = await fetch(
    'https://api.github.com/repos/' + repository + '/actions/' + suffix,
    {
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
      headers: { Accept: 'application/vnd.github+json' },
    },
  );
  ensure(response.status === 200, 'public run metadata unavailable');
  return response.json();
}
export async function trustedQualification(
  context,
  read = metadata,
  lookup = findRelease,
) {
  const { head, runId, attempt, candidateTag } = context;
  ensure(
    /^[1-9]\d*$/.test(runId) && /^[1-9]\d*$/.test(attempt),
    'run selector',
  );
  const route = 'runs/' + runId;
  const run = await read(route);
  const records = await read(
    route + '/attempts/' + attempt + '/jobs?per_page=100',
  );
  ensure(records.total_count === records.jobs.length, 'truncated jobs');
  const list = await read(route + '/artifacts?per_page=100');
  ensure(list.total_count === list.artifacts.length, 'truncated artifacts');
  const expected = 'qualified-' + head + '-' + runId + '-' + attempt;
  const matches = list.artifacts.filter((a) => a.name === expected);
  ensure(
    matches.length === 1 &&
      Number.isSafeInteger(matches[0].id) &&
      matches[0].id > 0,
    'artifact lookup',
  );
  const artifact = await read('artifacts/' + matches[0].id);
  ensure(
    artifact.id === matches[0].id && artifact.digest === matches[0].digest,
    'artifact lookup changed',
  );
  const draft = lookup(candidateTag);
  const receiptDigest = verifyAttempt({
    context,
    run,
    jobs: records.jobs,
    artifact,
    draft,
  });
  return { draft, receiptDigest };
}
async function* download(id) {
  const child = spawn(
    'gh',
    [
      'api',
      '-H',
      'Accept: application/octet-stream',
      'repos/' + repository + '/releases/assets/' + id,
    ],
    { stdio: ['ignore', 'pipe', 'ignore'] },
  );
  const done = new Promise((resolve) => {
    child.once('error', () => resolve(false));
    child.once('close', (code) => resolve(code === 0));
  });
  try {
    for await (const chunk of child.stdout) yield chunk;
    ensure(await done, 'asset download');
  } finally {
    if (child.exitCode === null) child.kill();
  }
}

export async function downloadFiles(files, output, stream = download) {
  await mkdir(output, { mode: 0o700 });
  for (const { name, id, size, digest } of files) {
    ensure(
      /^[a-zA-Z0-9][a-zA-Z0-9.-]+$/.test(name) &&
        Number.isSafeInteger(id) &&
        id > 0,
      'unsafe filename or id',
    );
    const out = await open(join(output, name), 'wx', 0o600);
    try {
      const hash = createHash('sha256');
      let count = 0;
      for await (const chunk of stream(id)) {
        count += chunk.length;
        ensure(count <= size, 'oversized asset');
        hash.update(chunk);
        await out.writeFile(chunk);
      }
      ensure(
        count === size && 'sha256:' + hash.digest('hex') === digest,
        'truncated or changed asset',
      );
    } finally {
      await out.close();
    }
  }
}
export async function restore(context, proof, stream = download) {
  const root = await mkdtemp(join(tmpdir(), 'verified-release-'));
  const directory = join(root, 'files');
  try {
    await downloadFiles(
      filesFor(proof.draft, context, true),
      directory,
      stream,
    );
    const names = await verifyBytes({
      directory,
      context,
      receiptDigest: proof.receiptDigest,
      inspectOnly: context.publish === false,
    });
    return { directory, names, root };
  } catch (error) {
    await rm(root, { recursive: true, force: true });
    throw error;
  }
}

export async function publicBytes(
  release,
  context,
  proof,
  output,
  stream = download,
) {
  const files = filesFor(release, context, false);
  const expected = filesFor(proof.draft, context, true);
  ensure(
    files.every(
      (f, i) =>
        f.digest === expected[i].digest &&
        f.name === expected[i].name &&
        f.size === expected[i].size,
    ),
    'public inventory differs',
  );
  await downloadFiles(files, output, stream);
}
export function latestRelease(context) {
  const release = findRelease('v' + context.version);
  ensure(
    api('releases/latest').id === release.id,
    'later or non-current version',
  );
  return release;
}
