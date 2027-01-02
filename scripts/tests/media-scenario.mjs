import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
import { get } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';
import { captureFeed } from '../e2e-capture-feed.mjs';
import { restoreDialogs, withinStep } from '../e2e-media-progress.mjs';
import { monitoredMedia } from '../macos/media-scenario.mjs';

const releasePipe = {
  skip: process.platform === 'win32' && 'Mac release private pipes',
};
const childOptions = { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] };

test(
  'live steps reach the parent before the child exits, filtering paths, malformed and split lines',
  releasePipe,
  async (t) => {
    const cwd = await mkdtemp(join(tmpdir(), 'synthetic-report-'));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    const marks = [];
    const result = await monitoredMedia(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `
    import { existsSync, writeSync } from 'node:fs';
    import { setTimeout as delay } from 'node:timers/promises';
    writeSync(3, 'MEDIA secret\\nMEDIA video path\\nMEDIA seek-7\\nMEDIA seek-');
    await delay(10);
    writeSync(3, '2\\n');
    for(let i=0; !existsSync('observed') && i<200; i++) await delay(10);
    if(!existsSync('observed')) process.exit(7);
    writeSync(3, 'MEDIA input=network segments=4 feed=flowing pending=1\\nMEDIA complete\\n');
    writeSync(4, '218');
  `,
      ],
      { ...childOptions, cwd },
      (step) => {
        marks.push(step);
        if (step === 'seek-2') writeFileSync(join(cwd, 'observed'), 'ok');
      },
    );
    assert.equal(result.error, undefined);
    assert.equal(result.status, 0);
    assert.equal(result.output[4], '218');
    assert.deepEqual(marks, [
      'seek-2',
      'input=network segments=4 feed=flowing pending=1',
      'complete',
    ]);
  },
);

test(
  'a premature zero exit and a failure after cleanup both fail',
  releasePipe,
  async () => {
    for (const [source, expected] of [
      ["require('fs').writeSync(3,'MEDIA complete-private\\n')", 'incomplete'],
      [
        "require('fs').writeSync(3,'MEDIA complete\\n');process.exitCode=3",
        'nonzero',
      ],
    ]) {
      const steps = [];
      const result = await monitoredMedia(
        process.execPath,
        ['-e', source],
        childOptions,
        (step) => steps.push(step),
      );
      assert.ok(result.error || result.status !== 0);
      assert.equal(steps.at(-1), expected);
    }
  },
);

test('evaluation that never acknowledges cannot prevent failure cleanup', async () => {
  await assert.rejects(
    withinStep(() => new Promise(() => {}), 25),
    { code: 'ETIMEDOUT' },
  );
  assert.equal(await withinStep(async () => 11), 11);
});

function producer() {
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    exitCode: null,
    signalCode: null,
    kill() {
      this.signalCode = 'SIGTERM';
      this.emit('exit', null, 'SIGTERM');
    },
  });
  const feed = captureFeed('synthetic', 'private', () => {
    setImmediate(() => child.stdout.write('data'));
    return child;
  });
  return { child, feed };
}

async function open(feed) {
  const port = await feed.listen();
  const req = get('http://127.0.0.1:' + port + '/live.ts');
  const [res] = await once(req, 'response');
  res.on('error', () => {});
  await once(res, 'data');
}

test('a disconnected response still owns its producer until process and stdio close', async () => {
  const { child, feed } = producer();
  await open(feed);
  const exiting = once(child, 'exit');
  feed.disconnect();
  await exiting;
  assert.match(
    feed.state({ kind: 'private', segmentCount: Infinity }),
    /^input=other segments=unknown feed=flowing pending=1$/,
  );
  let settled = false;
  const cleanup = feed.close().then(() => {
    settled = true;
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(settled, false);
  child.emit('close', null, 'SIGTERM');
  await cleanup;
  assert.match(
    feed.state({ kind: 'network', segmentCount: 3 }),
    /feed=closed pending=0$/,
  );
});

test('producer EOF before nonzero exit must not be attributed to a client disconnect', async () => {
  const { child, feed } = producer();
  await open(feed);
  const ended = once(child.stdout, 'end');
  child.stdout.end();
  await ended;
  await new Promise((resolve) => setImmediate(resolve));
  child.exitCode = 1;
  child.emit('exit', 1, null);
  child.emit('close', 1, null);
  await assert.rejects(feed.close(), /producer failed/);
});

test('Playlist cleanup timeout preserves a failed operation but fails an otherwise successful operation', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const failed of [true, false]) {
    const restore = restoreDialogs({ evaluate: () => new Promise(() => {}) }, failed);
    t.mock.timers.tick(5000);
    if (failed) await restore;
    else await assert.rejects(restore, { code: 'ETIMEDOUT' });
  }
  let restored = 0;
  const handle = {
    evaluate: fn => fn(() => ++restored),
    dispose: async () => { throw Error('disposal'); },
  };
  await restoreDialogs(handle, true);
  await assert.rejects(restoreDialogs(handle, false), /disposal/);
  assert.equal(restored, 2);
});
