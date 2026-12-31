import { once, EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import test from 'node:test';
import { finishDesktop } from '../macos/signed-process-boundary.mjs';
import { osExitState } from '../macos/failed-launcher-exit.mjs';

test('accept only a direct child and report only allowlisted process facts', () => {
  const child = { pid: 9249, exitCode: null, signalCode: null };
  const read =
    (stdout, status = 0, stderr = '') =>
    () => ({ status, stdout, stderr });
  const sample = (txt) => osExitState(child, read(txt));
  assert.equal(sample(process.pid + ' S+ 0:00.28'), 'sleeping cpu=0:00.28');
  assert.equal(sample(process.pid + ' Z 0:00.00'), 'zombie cpu=0:00.00');
  assert.equal(sample(process.pid + 1 + ' S 0:00.33'), 'unknown');
  assert.equal(sample(process.pid + ' S private path'), 'unknown');
  assert.equal(osExitState(child, read('', 1)), 'not-listed');
  assert.equal(osExitState(child, read('', 1, 'private')), 'unknown');
  assert.equal(
    osExitState(child, () => {
      throw Error('private');
    }),
    'unknown',
  );
});

test('a clean exit with pending transport remains a failure and does not signal the child', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const child = Object.assign(new EventEmitter(), {
    pid: 399,
    exitCode: null,
    stdout: { closed: true },
    stderr: { closed: false, readableEnded: false },
    kill: () => assert.fail('must never signal an exited process'),
  });
  const logs = [];
  const result = finishDesktop(
    { process: () => child },
    () => new Promise(() => {}),
    (line) => logs.push(line),
    true,
    (stage) => logs.push(stage),
  );
  child.exitCode = 0;
  child.emit('exit');
  t.mock.timers.tick(5000);
  await assert.rejects(result, /shutdown timed out/);
  assert.match(logs[0], /signed-exit clean request=pending/);
  assert.match(logs[1], /os=reaped childClose=0 stdout=closed stderr=pending$/);
  assert.equal(logs[2], 'deadline');
  assert.equal(child.listenerCount('close'), 0);
});

test('a late exit never repairs the frozen failure and cleanup awaits the actual child', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const log = [];
  let killed = false;
  const child = Object.assign(new EventEmitter(), {
    pid: Number.MAX_SAFE_INTEGER,
    kill: (s) => {
      assert.equal(s, 'SIGKILL');
      killed = true;
      return true;
    },
  });
  const pending = finishDesktop(
    { process: () => child },
    async () => {},
    (s) => log.push(s),
    true,
  );
  await Promise.resolve();
  t.mock.timers.tick(4999);
  assert.deepEqual(log, []);
  t.mock.timers.tick(1);
  await Promise.resolve();
  await Promise.resolve();
  assert.ok(killed);
  assert.equal(log[0], 'CLOCK signed-exit pending request=done ms=na');
  assert.equal(log.length, 2);
  child.exitCode = 0;
  child.emit('exit');
  await assert.rejects(pending, /shutdown timed out/);
  assert.match(log[2], /signed-reap sent=1 reaped=1/);
  assert.equal(child.listenerCount('exit'), 0);
});

test(
  'an actual live child is reaped before failed launcher cleanup returns',
  {
    skip: process.platform === 'win32',
  },
  async (t) => {
    const child = spawn(
      process.execPath,
      ['-e', "process.stdout.write('ready');setInterval(()=>{},1000)"],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
    t.after(() => {
      if (child.exitCode == null && child.signalCode == null)
        child.kill('SIGKILL');
    });
    await once(child.stdout, 'data');
    const logs = [];
    await assert.rejects(
      finishDesktop(
        { process: () => child },
        async () => {
          throw Error('not for output');
        },
        (s) => logs.push(s),
        true,
      ),
      /shutdown request failed/,
    );
    assert.equal(child.signalCode, 'SIGKILL');
    assert.match(logs[0], /signed-exit pending request=failed/);
    assert.match(logs[1], /os=(running|sleeping|idle|blocked) cpu=/);
    assert.match(logs[2], /signed-reap sent=1 reaped=1/);
    assert.ok(!logs.join('').includes('not for output'));
  },
);

import { imageObservers } from '../macos/signed-process-boundary.mjs';
import { cleanupSignedDmg } from '../macos/signed-dmg-e2e.mjs';

test('only a verified image distinguishes remaining launcher and helper mappings', () => {
  const logs = [];
  const samples = [
    new Set([17, 18]),
    new Set([17, 18]),
    new Set([18]),
    undefined,
  ];
  const observe = imageObservers(
    'private',
    17,
    (l) => logs.push(l),
    () => samples.shift(),
  );
  observe('deadline');
  observe('active');
  observe('deadline');
  observe('failed');
  assert.match(logs[0], /deadline mapped=na parent=na/);
  assert.match(logs[2], /deadline mapped=1 parent=0/);
  assert.match(logs[3], /failed mapped=na parent=na/);
  assert.ok(logs.every((l) => !l.includes('private')));
});

test('cleanup never detaches or removes a profile while its launcher is still running', async () => {
  const touched = [];
  const ops = {
    detach: () => touched.push('detach'),
    removeMount: () => touched.push('rmdir'),
    removeProfile: () => touched.push('profile'),
  };
  const launcher = { exitCode: null, signalCode: null, killed: true };
  const context = {
    launcher,
    profile: 'synthetic',
    mount: 'synthetic',
    attached: true,
  };
  await assert.rejects(cleanupSignedDmg(context, ops), /still active/);
  assert.deepEqual(touched, []);
  launcher.signalCode = 'SIGKILL';
  await cleanupSignedDmg(context, ops);
  assert.deepEqual(touched, ['detach', 'rmdir', 'profile']);
});

test('an immediate request rejection does not report a deadline', async () => {
  const child = Object.assign(new EventEmitter(), { pid: 723, exitCode: 0 });
  const phases = [];
  await assert.rejects(
    finishDesktop(
      { process: () => child },
      async () => {
        throw Error('private');
      },
      () => {},
      true,
      (phase) => phases.push(phase),
    ),
    /request failed/,
  );
  assert.deepEqual(phases, ['rejected']);
});

test(
  'real exit can precede close when a short-lived helper inherits stderr',
  {
    skip: process.platform === 'win32',
  },
  async (t) => {
    const child = spawn(
      process.execPath,
      [
        '-e',
        `
    const helper = require('node:child_process').spawn(process.execPath,
      ['-e','setTimeout(()=>{}, 550)'], {stdio:['ignore','ignore',2]});
    helper.unref();
  `,
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
    const logs = [];
    const closed = once(child, 'close');
    const exited = once(child, 'exit');
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const verdict = finishDesktop(
      { process: () => child },
      () => closed,
      (line) => logs.push(line),
      true,
    );
    await exited;
    t.mock.timers.tick(5000);
    await assert.rejects(verdict, /shutdown timed out/);
    await closed;
    assert.match(logs[0], /signed-exit clean request=pending/);
    assert.match(logs[1], /os=reaped childClose=0 stdout=\w+ stderr=pending$/);
    assert.equal(child.killed, false);
  },
);
