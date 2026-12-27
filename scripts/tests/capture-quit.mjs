import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { quitCaptureFixture } from '../e2e-capture-quit.mjs';

function fixture(mode) {
  const child = Object.assign(new EventEmitter(), { exitCode: null, signalCode: null });
  let kills = 0;
  child.kill = signal => {
    assert.equal(signal, 'SIGKILL');
    kills++;
  };
  const app = Object.assign(new EventEmitter(), {
    process: () => child,
    evaluate: async () => {
      if (mode === 'stuck') return;
      child.exitCode = mode === 'failed' ? 1 : 0;
      child.emit('exit', child.exitCode, mode === 'signal' ? 'SIGTERM' : null);
      if (mode !== 'transport') app.emit('close');
    },
  });
  return { app, kills: () => kills };
}

test('capture restart needs both a clean exit and a closed transport, even on synchronous quit', async () => {
  const normal = fixture('normal');
  await quitCaptureFixture(normal.app, 'absent', 100);
  assert.equal(normal.kills(), 0);
  for (const [mode, failure] of [
    ['stuck', /timed out/], ['transport', /timed out/],
    ['failed', /unsuccessfully/], ['signal', /signal/],
  ]) {
    const sample = fixture(mode);
    await assert.rejects(quitCaptureFixture(sample.app, 'absent', 100), failure);
    assert.equal(sample.kills(), Number(mode === 'stuck'));
  }
});
