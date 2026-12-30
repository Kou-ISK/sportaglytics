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
  let calls = 0;
  let acknowledged = false;
  desktop.process = () => child;
  desktop.evaluate = async (run, file) => {
    const answer = run(
      { app, BrowserWindow: { getAllWindows: () => [win] } },
      file,
    );
    acknowledged = true;
    return answer;
  };
  app.quit = () => {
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
  await quitLauncher(desktop, dir, (line) => log.push(line));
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
