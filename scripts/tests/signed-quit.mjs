import './failed-launcher-exit.mjs';
import { quitSample, watchExit } from '../macos/signed-exit-observer.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { quitLauncher, verifyQuitTrace } from '../macos/signed-quit.mjs';

test('cold signed launcher keeps the normal quit guard and waits for exit and transport', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'launcher-quit-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const child = new EventEmitter();
  const desktop = new EventEmitter();
  const win = new EventEmitter();
  const app = new EventEmitter();
  const log = [];
  const probes = [];
  let calls = 0;
  let acknowledged = false;
  let held = true;
  win.once('closed', () => {
    held = false;
  });
  desktop.process = () => child;
  desktop.evaluate = async (run, file) => {
    const answer = run(
      {
        app,
        BrowserWindow: { getAllWindows: () => [win] },
        globalShortcut: { isRegistered: () => held },
      },
      file,
    );
    acknowledged = true;
    return answer;
  };
  desktop.close = async () => {
    assert.equal(acknowledged, true);
    calls++;
    app.emit('before-quit', { defaultPrevented: true });
    app.emit('before-quit', { defaultPrevented: false });
    win.emit('closed');
    app.emit('will-quit', { defaultPrevented: false });
    app.emit('quit', {}, 0);
    child.exitCode = 0;
    child.emit('exit');
    setImmediate(() => {
      assert.equal(log.length, 0);
      desktop.emit('close');
    });
  };
  await quitLauncher(desktop, dir, (line) =>
    (line.startsWith('CLOCK signed-boundary') ||
    line.startsWith('CLOCK signed-work') ||
    line.startsWith('CLOCK signed-driver')
      ? probes
      : log
    ).push(line),
  );
  assert.match(probes[0], /ack process=unknown closed=0/);
  assert.match(probes[1], /end process=exited closed=1/);
  assert.equal(probes[2], 'CLOCK signed-driver end state=unknown');
  assert.match(
    probes[3],
    /^CLOCK signed-work accepted fs=\d+ helpers=\d+ playlist=1$/,
  );
  assert.match(
    probes[4],
    /^CLOCK signed-work quit fs=\d+ helpers=\d+ playlist=0$/,
  );
  assert.equal(calls, 1);
  assert.match(log[0], /^CLOCK signed-exit clean request=done ms=\d+$/);
  assert.match(log[3], /^CLOCK signed-quit before-quit-held ms=\d+$/);
  assert.match(log.at(-1), /^CLOCK signed-quit quit ms=\d+$/);
});

test('signed quit never treats an incomplete, repeated or abnormal shutdown as success', () => {
  const trace =
    'accepted 0\nrequested 1\nbefore-quit-held 1\nbefore-quit 2\nclosed 3\nwill-quit 4\nquit 5\n';
  assert.equal(
    verifyQuitTrace(trace, () => {}),
    true,
  );
  for (const change of [
    trace.replace('before-quit-held 1\n', ''),
    trace.replace(
      'before-quit-held 1\nbefore-quit 2',
      'before-quit 2\nbefore-quit-held 2',
    ),
    trace.replace('requested 1\n', ''),
    trace.replace('closed 3\n', ''),
    trace.replace('will-quit 4', 'will-quit-held 4'),
    trace.replace('quit 5', 'abnormal 5'),
    trace.replace('requested 1', 'requested 1\nrequested 1'),
    trace.replace('requested 1', 'requested 1 fs=0 helpers=0'),
    trace.replace('quit 5', 'quit 5 fs=0 helpers=private-content'),
    trace.replace('quit 5', 'quit 5 fs=9999999 helpers=1'),
    trace.replace('quit 5', 'quit 5 fs=0 helpers=0 playlist=private-content'),
    trace.replace('quit 5', 'quit 5 fs=0 helpers=0 playlist=2'),
    trace.replace('will-quit 4\n', 'quit 4 fs=2 helpers=0\n'),
    trace + 'private-content',
  ]) {
    const log = [];
    assert.equal(
      verifyQuitTrace(change, (line) => log.push(line)),
      false,
    );
    assert.ok(log.every((line) => !line.includes('private-content')));
  }
});

test('failed inspector delivery cannot be swallowed or retried', async () => {
  const desktop = new EventEmitter();
  const child = new EventEmitter();
  let killed = false,
    attempts = 0;
  child.kill = (signal) => {
    killed = signal === 'SIGKILL';
  };
  desktop.process = () => child;
  desktop.evaluate = async () => {
    attempts++;
    throw Error('private-content');
  };
  const log = [];
  await assert.rejects(
    quitLauncher(desktop, join(tmpdir(), 'absent-profile'), (line) =>
      log.push(line),
    ),
    /shutdown request failed/,
  );
  assert.ok(killed);
  assert.equal(attempts, 1);
  assert.equal(log[0], 'CLOCK signed-exit pending request=failed ms=na');
  assert.ok(log.every((line) => !line.includes('private-content')));
});

test('slow exit observation never emits stderr, process IDs or arbitrary ps fields', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const desktop = new EventEmitter();
  const child = {
    pid: 123456,
    stderr: new EventEmitter(),
    exitCode: null,
    signalCode: null,
  };
  desktop.process = () => child;
  const log = [];
  let finish;
  const observer = watchExit(
    desktop,
    (line) => log.push(line),
    (pid, fn) => {
      assert.equal(pid, child.pid);
      finish = fn;
    },
  );
  child.stderr.emit(
    'data',
    Buffer.from('private debugger-url Waiting for the debugger'),
  );
  child.stderr.emit('data', Buffer.from(' to disconnect... private'));
  observer.accepted();
  t.mock.timers.tick(1800);
  finish('S+ 0:01.34');
  assert.match(
    log[1],
    /sample process=sleeping cpu=0:01.34 closed=0 debuggerWaitSeen=1/,
  );
  t.mock.timers.tick(2000);
  desktop.emit('close');
  child.exitCode = 0;
  observer.stop();
  assert.match(log[2], /end process=exited closed=1/);
  finish('private');
  assert.equal(log.length, 3);
  assert.equal(desktop.listenerCount('close'), 0);
  assert.equal(child.stderr.listenerCount('data'), 0);
  assert.ok(log.every((line) => !/private|debugger-url|123456/.test(line)));
  for (const invalid of [
    'R invalid 0:01',
    'S 0:01\nprivate',
    'Z 0:02 private',
    '',
  ])
    assert.equal(quitSample(invalid), 'unknown');
});

test('driver close alone cannot replace main delivery, guards and exit', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'driver-no-quit-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const desktop = new EventEmitter();
  const child = new EventEmitter();
  desktop.process = () => child;
  desktop.evaluate = async (run, file) =>
    run(
      {
        app: new EventEmitter(),
        BrowserWindow: { getAllWindows: () => [new EventEmitter()] },
      },
      file,
    );
  desktop.close = async () => {
    desktop.emit('close');
    child.exitCode = 0;
    child.emit('exit');
  };
  await assert.rejects(
    quitLauncher(desktop, dir, () => {}),
    /Incomplete/,
  );
});

test('driver evidence accepts only a unique local socket on the launcher inspector port', async () => {
  const { matchDriver } = await import('../macos/launcher-driver.mjs');
  const socket = { remoteAddress: '127.0.0.1', remotePort: 1234 };
  assert.equal(matchDriver([socket], 1234), socket);
  assert.equal(matchDriver([socket, { ...socket }], 1234), undefined);
  assert.equal(matchDriver([socket], 1235), undefined);
  assert.equal(
    matchDriver([{ ...socket, remoteAddress: '192.0.2.1' }], 1234),
    undefined,
  );
  assert.equal(matchDriver([{}], undefined), undefined);
});

test('every mounted loader input must match the installed baseline, including after remount', async (t) => {
  const { compareStartupFiles } = await import('../macos/previous-mounted-control.mjs');
  const { mkdir, writeFile, realpath } = await import('node:fs/promises');
  const root = await realpath(mkdtempSync(join(tmpdir(), 'signed-files-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const base = join(root, 'installation');
  const mount = join(root, 'mount');
  const names = [
    ['MacOS', 'SporTagLytics'],
    ['Frameworks/Electron Framework.framework', 'Electron Framework'],
    ['Resources', 'app.asar'],
  ];
  const save = async (target, [folder, name], value) => {
    const dir = join(target, 'SporTagLytics.app', 'Contents', folder);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, name), value);
  };
  for (const name of names)
    for (const target of [base, mount]) await save(target, name, name[1]);
  const known = new Map();
  const phases = [];
  const compare = () => compareStartupFiles(base, mount, (phase, fn) => {
    phases.push(phase);
    return fn();
  }, known);
  await compare();
  assert.deepEqual(phases.splice(0), [
    'installed-main', 'main', 'installed-framework', 'framework',
    'installed-archive', 'archive',
  ]);
  await compare();
  assert.deepEqual(phases.splice(0), ['main', 'framework', 'archive']);
  for (const name of names) {
    await save(mount, name, 'different');
    await assert.rejects(compare(), /differs/);
    await save(mount, name, name[1]);
  }
  await compare();
  if (process.platform !== 'win32') {
    const { unlink, symlink } = await import('node:fs/promises');
    const relative = join('SporTagLytics.app', 'Contents', ...names[1]);
    await unlink(join(mount, relative));
    await symlink(join(base, relative), join(mount, relative));
    await assert.rejects(compare(), /Invalid startup file/);
  }
});

test('verify only the actual mounted control with its nested code before launch', async (t) => {
  const { verifyMountedControl } = await import('../macos/previous-mounted-control.mjs');
  const { mkdir, realpath } = await import('node:fs/promises');
  const root = await realpath(mkdtempSync(join(tmpdir(), 'signed-mount-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bundle = join(root, 'SporTagLytics.app');
  let checks = 0;
  const verify = (tool, args, options) => {
    assert.equal(tool, '/usr/bin/codesign');
    assert.deepEqual(args, ['--verify', '--strict', '--deep', bundle]);
    assert.equal(options.stdio, 'pipe');
    ++checks;
  };
  await assert.rejects(verifyMountedControl(root, verify), { code: 'ENOENT' });
  await mkdir(bundle);
  await verifyMountedControl(root, verify);
  assert.equal(checks, 1);
});

test('four pinned read-only controls use distinct mounts and recheck after detach', async (t) => {
  const { mountedControls } =
    await import('../macos/previous-mounted-control.mjs');
  const { rmdirSync } = await import('node:fs');
  const root = mkdtempSync(join(tmpdir(), 'signed-control-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const fault of ['', 'check', 'attach', 'archive', 'signature', 'launch', 'detach', 'rmdir', 'recheck']) {
    const seen = new Set();
    const steps = [];
    const marks = [];
    const step = (name) => {
      steps.push(name);
      if (name === fault) throw Error('synthetic failure');
    };
    let checked = false;
    const action = mountedControls(
      root,
      (mount) => {
        assert.ok(seen.has(mount));
        step('launch');
      },
      (line) => marks.push(line),
      {
        check: (image) => {
          assert.equal(
            image,
            join(root, 'release-031/SporTagLytics-0.31.0-arm64.dmg'),
          );
          checked = !checked;
          step(checked ? 'check' : 'recheck');
        },
        attach: (mount) => {
          assert.ok(!seen.has(mount));
          seen.add(mount);
          step('attach');
        },
        compare: async (installed, mount, measure) => {
          assert.equal(installed, join(root, 'release-031/baseline'));
          assert.ok(seen.has(mount));
          await measure('archive', () => step('archive'));
        },
        verify: (mount) => {
          assert.ok(seen.has(mount));
          step('signature');
        },
        users: () => 0,
        mapped: () => new Set([42]),
        detach: (mount) => {
          assert.ok(seen.has(mount));
          step('detach');
        },
        removeMount: (mount) => {
          step('rmdir');
          rmdirSync(mount);
        },
      },
    );
    if (fault) {
      await assert.rejects(action, { message: 'Public control failed at ' + fault });
      assert.ok(marks.some((line) =>
        line.startsWith('CLOCK previous-mounted-1 ' + fault + ' failed ms=')
      ));
      assert.deepEqual(marks.filter((line) => !line.startsWith('CLOCK ')), [
        'START previous-mounted-1',
        'FAIL previous-mounted-1',
      ]);
      if (fault === 'archive' || fault === 'signature') {
        assert.ok(!steps.includes('launch'));
        assert.deepEqual(steps.slice(-2), ['detach', 'rmdir']);
      }
      if (fault !== 'check') assert.ok(steps.includes('detach'));
    } else {
      await action;
      assert.equal(seen.size, 4);
      assert.deepEqual(
        steps,
        Array(4)
          .fill(['check', 'attach', 'archive', 'signature', 'launch', 'detach', 'rmdir', 'recheck'])
          .flat(),
      );
      assert.equal(marks.at(-1), 'PASS previous-mounted-4');
    }
  }
});

test('a launch exception survives cleanup diagnostics without exposing either exception', async (t) => {
  const { mountedControls } = await import('../macos/previous-mounted-control.mjs');
  const root = mkdtempSync(join(tmpdir(), 'signed-control-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const marks = [];
  const fail = () => { throw Error('private'); };
  await assert.rejects(
    mountedControls(root, fail, (line) => marks.push(line), {
      check() {},
      attach() {},
      compare() {},
      verify() {},
      detach() { throw Object.assign(Error('private'), { code: 'EBUSY' }); },
      removeMount() { assert.fail('detach failed'); },
      mapped: () => new Set([42]),
    }),
    { message: 'Public control failed at detach' },
  );
  const report = marks.join('\n');
  assert.match(report, /launch failed ms=\d+\nCLOCK previous-mounted-1 detach EBUSY/);
  assert.match(report, /cleanup mapped=1/);
  assert.doesNotMatch(report, /rmdir|private|recheck/);
});

test('only wait for observed open files on the pinned volume, never print paths or PIDs', async () => {
  const { openVolumeUsers, observeVolumeRelease } = await import('../macos/previous-mounted-control.mjs');
  const root = '/private/fixture';
  const probe = (status, stdout, stderr = '') => openVolumeUsers(root, 500, (file, args, options) => {
    assert.equal(file, '/usr/sbin/lsof');
    assert.deepEqual(args, ['-nP', '-t', '+w', '+D', root]);
    assert.equal(options.timeout, 500);
    return { status, stdout, stderr };
  });
  assert.equal(probe(0, '34184\n34184\n35942\n'), 2);
  assert.equal(probe(1, ''), 0);
  assert.equal(probe(1, '34184\n', 'partial'), 1);
  for (const value of [probe(1, '', root), probe(0, root), probe(2, ''), probe(0, '')])
    assert.equal(value, undefined);
  for (const [values, first, last, elapsed] of [
    [[0], '0', '0', 0],
    [[2, 1, 0], '2', '0', 150],
    [[1, undefined], '1', 'na', 75],
    [[1], '1', '1', 2000],
  ]) {
    const marks = [];
    let time = 0;
    await observeVolumeRelease(root, (s) => marks.push(s), {
      now: () => time,
      users: () => values.length > 1 ? values.shift() : values[0],
      sleep: async (ms) => { time += ms; },
    });
    assert.equal(time, elapsed);
    assert.match(marks.join(''), new RegExp('^files first=' + first + ' last=' + last + ' samples=[0-9]+ ms=' + elapsed + '$'));
  }
});

test('one ordinary detach after release, a persistent busy volume is still a failure', async (t) => {
  const { mountedControls } = await import('../macos/previous-mounted-control.mjs');
  const root = mkdtempSync(join(tmpdir(), 'mounted-control-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  let time = 0;
  let launches = 0;
  let detached = 0;
  let removed = 0;
  const marks = [];
  const action = mountedControls(root, async () => { launches++; }, (s) => marks.push(s), {
    check() {}, attach() {}, compare() {}, verify() {}, now: () => time,
    sleep: async (ms) => { time += ms; },
    users: () => time < 75 || launches === 2 ? 1 : 0,
    detach() {
      detached++;
      assert.ok(time >= 75);
      if (launches === 2) throw Object.assign(Error('private'), { code: 'EBUSY' });
    },
    removeMount() { removed++; },
    mapped: () => new Set(),
  });
  await assert.rejects(action, { message: 'Public control failed at detach' });
  assert.equal(launches, 2);
  assert.equal(detached, 2);
  assert.equal(removed, 1);
  assert.equal(time, 2075);
  assert.equal(marks.at(-1), 'FAIL previous-mounted-2');
  assert.doesNotMatch(marks.join(' '), /private/);
});

for (const event of [true, false]) {
  test(
    'a clean process alone cannot satisfy launcher close, event=' + event,
    async (t) => {
      t.mock.timers.enable({ apis: ['setTimeout'] });
      const desktop = new EventEmitter();
      const child = Object.assign(new EventEmitter(), {
        pid: 923,
        exitCode: null,
      });
      const logs = [];
      desktop.process = () => child;
      desktop.evaluate = async () => ({ armed: true });
      desktop.close = async () => {
        child.exitCode = 0;
        child.emit('exit');
        child.emit('close');
        if (event) {
          desktop.emit('close');
          await new Promise(() => {});
        }
      };
      const dir = mkdtempSync(join(tmpdir(), 'launcher-boundary-'));
      t.after(() => rmSync(dir, { recursive: true, force: true }));
      const verdict = quitLauncher(desktop, dir, (line) => logs.push(line));
      await new Promise((resolve) => setImmediate(resolve));
      t.mock.timers.tick(5000);
      await assert.rejects(verdict, /shutdown timed out/);
      assert.ok(
        logs.includes(
          'CLOCK signed-transport command=' +
            (event ? 'pending event=1' : 'resolved event=0') +
            ' driver=unknown',
        ),
      );
      assert.ok(logs.some((line) => line.includes('os=reaped childClose=1')));
      assert.ok(!logs.some((line) => line.includes(dir)));
    },
  );
}
