// Test process only. No network, credentials, git pushes or GitHub writes.
import cp from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import {
  readFileSync,
  writeFileSync,
  copyFileSync,
  createReadStream,
  existsSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { basename } from 'node:path';
import { EventEmitter } from 'node:events';
import assert from 'node:assert/strict';

const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
const input = read('input.json');
const { run, artifact, context } = input;
const exec = cp.execFileSync;
const mode = process.env.HANDOFF;
globalThis[Symbol.for('qualification.mock')] = true;
const byTag = () => ['draft.json', 'stable.json'].filter(existsSync).map(read);
const fakeGh = (args) => {
  if (args[0] === 'release') {
    assert.equal(args[1], 'create');
    assert.ok(args.includes('--verify-tag'));
    const draft = args.includes('--draft');
    assert.equal(mode, draft ? 'qualify' : 'promote');
    const tag = draft ? context.candidateTag : 'v' + context.version;
    assert.equal(args[2], tag);
    assert.ok(!byTag().some((r) => r.tag_name === tag));
    const assets = args.slice(args.indexOf('--notes') + 2).map((file, i) => {
      const id = (draft ? 100 : 200) + i;
      const bytes = readFileSync(file);
      copyFileSync(file, 'asset-' + id);
      return {
        id,
        name: basename(file),
        state: 'uploaded',
        size: bytes.length,
        digest: 'sha256:' + createHash('sha256').update(bytes).digest('hex'),
      };
    });
    assert.equal(assets.length, draft ? 9 : 8);
    writeFileSync(
      draft ? 'draft.json' : 'stable.json',
      JSON.stringify({
        draft,
        prerelease: false,
        tag_name: tag,
        id: draft ? 432 : 433,
        assets,
      }),
      { flag: 'wx' },
    );
    return '';
  }
  assert.equal(args[0], 'api');
  if (args.includes('--paginate')) {
    if (args.at(-1) === '.[].tag_name')
      return byTag()
        .map((r) => r.tag_name)
        .join('\n');
    return byTag()
      .map((r) => JSON.stringify([r.id, r.tag_name]))
      .join('\n');
  }
  const suffix = args[1].split('/').at(-1);
  const release = byTag().find(
    (r) => String(r.id) === suffix || (suffix === 'latest' && !r.draft),
  );
  assert.ok(release);
  return JSON.stringify(release);
};
cp.execFileSync = (file, args, options) => {
  if (file === 'gh') return fakeGh(args);
  if (file === process.execPath) {
    assert.deepEqual(args, ['scripts/macos/release-guard.mjs']);
    return exec(file, ['--import', import.meta.url, args[0]], options);
  }
  assert.equal(file, 'git');
  if (args[0] === 'rev-parse')
    return args[1] === 'HEAD' ? context.head : context.tree;
  assert.equal(args[0], 'ls-remote');
  const tags = ['refs/heads/main', 'refs/tags/' + context.candidateTag];
  if (['promote', 'tap-only', 'standard'].includes(mode))
    tags.push('refs/tags/v' + context.version);
  return tags.map((ref) => context.head + '\t' + ref).join('\n');
};
cp.spawn = (file, args) => {
  assert.equal(file, 'gh');
  const id = Number(args.at(-1).split('/').at(-1));
  const obj = new EventEmitter();
  obj.stdout = createReadStream('asset-' + id);
  obj.stdout.on('end', () => {
    obj.exitCode = 0;
    obj.emit('close', 0);
  });
  return obj;
};
syncBuiltinESMExports();
globalThis.fetch = async (url, opts) => {
  assert.equal(opts.redirect, 'error');
  assert.ok(!opts.headers.Authorization);
  const base =
    'https://api.github.com/repos/' + context.repository + '/actions/';
  const jobs = input.jobs;
  jobs[2].name = 'Qualified ' + readFileSync('output', 'utf8').trim().slice(4);
  const response = {
    'runs/123': run,
    'runs/123/attempts/2/jobs?per_page=100': { jobs, total_count: jobs.length },
    'runs/123/artifacts?per_page=100': {
      artifacts: [artifact],
      total_count: 1,
    },
    'artifacts/88': artifact,
  };
  assert.ok(url.startsWith(base));
  const result = response[url.slice(base.length)];
  assert.ok(result);
  return { status: 200, json: async () => result };
};
