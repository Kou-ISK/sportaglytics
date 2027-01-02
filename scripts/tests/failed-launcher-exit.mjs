import { once, EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import test from 'node:test';
import { closeScenarioDesktop, finishDesktop } from '../macos/signed-process-boundary.mjs';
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

test('scenario shutdown needs ordinary close, its event and clean exit in five seconds', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  for (const mode of ['normal', 'late-event', 'missing-event', 'rejected', 'abnormal']) {
    const child = Object.assign(new EventEmitter(), {
      exitCode: null, signalCode: null,
      kill() { assert.fail('already exited'); },
    });
    let requests = 0;
    const app = Object.assign(new EventEmitter(), {
      process: () => child,
      close: async () => {
        requests++;
        if (mode !== 'missing-event' && mode !== 'late-event') app.emit('close');
        child.exitCode = mode === 'abnormal' ? 1 : 0;
        child.emit('exit');
        if (mode === 'rejected') throw Error('private');
      },
    });
    const lines = [];
    const result = closeScenarioDesktop(app, line => lines.push(line));
    if (mode === 'missing-event' || mode === 'late-event') {
      await Promise.resolve();
      t.mock.timers.tick(4999);
      assert.deepEqual(lines, []);
      if (mode === 'late-event') app.emit('close');
      else t.mock.timers.tick(1);
    }
    if (mode === 'missing-event') await assert.rejects(result, /timed out/);
    else if (mode === 'rejected') await assert.rejects(result, /request failed/);
    else if (mode === 'abnormal') await assert.rejects(result, /abnormally/);
    else await result;
    assert.equal(requests, 1);
    assert.equal(app.listenerCount('close'), 0);
    assert.equal(child.listenerCount('exit'), 0);
    assert.equal(child.listenerCount('close'), 0);
    assert.ok(!lines.join('').includes('private'));
  }
});

test('distinguish a second existing loopback channel without leaking or closing it', async () => {
  const { observePeer } = await import('../macos/launcher-driver.mjs');
  const endpoint = port => Object.assign(new EventEmitter(), {
    remoteAddress: '127.0.0.1', remotePort: port, readyState: 'open', end: () => assert.fail('active operation'),
  });
  const inspector = endpoint(12345);
  const peer = endpoint(23456);
  const logs = [];
  const observe = (sockets, driver) =>
    observePeer(sockets, driver, line => logs.push(line), performance.now());
  assert.equal(observe([peer], undefined), undefined);
  assert.equal(observe([inspector], inspector), undefined);
  assert.equal(observe([inspector, peer, endpoint(34567)], inspector), undefined);
  const stale = Object.assign(endpoint(34567), { readyState: 'closed' });
  assert.equal(observe([inspector, stale], inspector), undefined);
  assert.equal(stale.listenerCount('close'), 0);
  const control = observe([inspector, peer], inspector);
  inspector.emit('close');
  assert.equal(control.state(), 'pending');
  peer.emit('close');
  assert.equal(control.state(), 'closed');
  control.stop();
  assert.equal(logs.length, 1);
  assert.match(logs[0], /^CLOCK signed-driver peer-closed ms=\d+$/);
  const stopped = observe([inspector, peer], inspector);
  stopped.stop();
  assert.equal(peer.listenerCount('close'), 0);
});

import { mainWait, observeWait } from '../macos/launcher-wait.mjs';

test('report only known main thread wait categories, never worker, summary or paths', () => {
  const trace = [
    'Path: /private/data',
    'Call graph:',
    '    9 Thread_19 DispatchQueue_1: com.apple.main-thread (serial)',
    '    + 9 fake (in private) + 123',
    '    +   9 _pthread_join (in libsystem_pthread.dylib) + 200',
    '    + !   8 __ulock_wait (in libsystem_kernel.dylib) + 10',
    '    9 Thread_20',
    '    + 9 mach_msg2_trap (in private) + 10',
    'Total number in stack:',
    '    + 10 fsync (in private)',
  ].join('\n');
  assert.equal(mainWait(trace), 'join+lock');
  assert.equal(mainWait(trace.replace('main-thread', 'worker')), 'unavailable');
  assert.equal(mainWait(trace.replace('_pthread_join', 'secret').replace('__ulock_wait', 'data')), 'unknown');
  assert.equal(mainWait('error private'), 'unavailable');
});

test('refuse unrelated or exited targets and suppress all sample errors and raw output', {
  skip: !process.getuid,
}, async () => {
  const child = { pid: 8910 };
  const valid = [child.pid, process.pid, process.getuid(), 'S+', 'poll'];
  let calls = 0;
  const run = (fields, result) => observeWait(child, (cmd, args, options) => {
    assert.deepEqual(options.stdio, ['ignore','pipe','pipe']);
    if (cmd === '/bin/ps') {
      assert.deepEqual(args, ['-p', '8910', '-o', 'pid=', '-o', 'ppid=', '-o', 'uid=', '-o', 'stat=', '-o', 'wchan=']);
      return { status: 0, stdout: fields.join(' ') };
    }
    assert.fail('unexpected ownership query');
  }, (cmd, args, options) => {
    calls++;
    assert.equal(cmd, '/usr/bin/sample');
    assert.deepEqual(args, ['8910', '1', '100', '-mayDie', '-file', '/dev/fd/1']);
    assert.equal(options.timeout, 15000);
    assert.deepEqual(options.stdio, ['ignore','pipe','pipe']);
    return result;
  });
  for (const [index, value] of [[0,1], [1,process.pid+1], [2,process.getuid()+1], [3,'Z']]) {
    assert.equal(await run(valid.with(index, value)), 'unverified');
  }
  assert.equal(calls, 0);
  const privateData = { stdout: 'private', stderr: 'private' };
  assert.equal(await run(valid, { status: 1, ...privateData }), 'channel=poll main=unavailable sample=failed');
  assert.equal(await run(valid.with(4, 'private'), { status: 0, ...privateData }), 'channel=unknown main=unavailable sample=complete');
  assert.equal(await run(valid, { error: { code: 'ETIMEDOUT' }, ...privateData }), 'channel=poll main=unavailable sample=timeout');
  assert.equal(await run(valid, { error: { code: 'ENOBUFS' }, ...privateData }), 'channel=poll main=unavailable sample=overflow');
  assert.equal(calls, 4);
  child.exitCode = 0;
  assert.equal(await run(valid), 'unverified');
  assert.equal(calls, 4);
});

test('a completed close delivered after the monotonic deadline fails even before timer dispatch', async (t) => {
  let elapsed = 0;
  t.mock.method(performance, 'now', () => elapsed);
  const child = Object.assign(new EventEmitter(), { exitCode: null });
  await assert.rejects(finishDesktop({ process: () => child }, async () => {
    elapsed = 5001;
    child.exitCode = 0;
    child.emit('exit');
  }), /shutdown timed out/);
});

test('OS report formatting after the verdict never delays reaping or rescues a late close', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const child = Object.assign(new EventEmitter(), {
    pid: Number.MAX_SAFE_INTEGER, exitCode: null, signalCode: null,
    kill(signal) {
      this.signalCode = signal;
      this.emit('exit');
      return true;
    },
  });
  const log = [];
  let finish;
  const report = new Promise(resolve => { finish = resolve; });
  const pending = finishDesktop(
    { process: () => child }, () => new Promise(() => {}),
    line => log.push(line), true,
    (phase) => { log.push(phase); return report; },
  );
  const failed = assert.rejects(pending, /shutdown timed out/);
  t.mock.timers.tick(5000);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(log[2], 'deadline');
  t.mock.timers.tick(2199);
  assert.equal(child.signalCode, null);
  t.mock.timers.tick(1);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(child.signalCode, 'SIGKILL');
  finish();
  await failed;
  assert.match(log[0], /signed-exit pending request=pending/);
  assert.match(log[3], /sent=1 reaped=1/);
});
