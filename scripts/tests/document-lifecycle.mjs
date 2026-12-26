import assert from 'node:assert/strict';
import test from 'node:test';
import {
  documentTimings,
  finishFirstRun,
  lastDocumentStep,
  waitForPackageTimeline,
} from '../e2e-document-lifecycle.mjs';

test('fresh launcher is ready only after tutorial dismissal and persistence', async () => {
  const events = [];
  await finishFirstRun({
    waitForURL: (match, options) => {
      assert.equal(match(new URL('about:blank')), false);
      assert.equal(match(new URL('file:///index.html#/timeline')), false);
      assert.equal(match(new URL('file:///index.html')), true);
      events.push(options.waitUntil);
    },
    bringToFront: () => events.push('foreground'),
    getByRole: (role, { name }) => ({
      click: () => events.push([role, name]),
      waitFor: (options) => events.push(options?.state ?? name),
    }),
    waitForFunction: (fn) => events.push(
      String(fn).includes('localStorage') ? 'persisted' : 'launcher-mounted',
    ),
  });
  assert.deepEqual(events, [
    'domcontentloaded', 'foreground', 'launcher-mounted', ['button', 'スキップ'], 'hidden', 'persisted', '分析を開始',
  ]);
});

test('closing is gated by a live, populated Timeline, not another window', async () => {
  const page = (route, closed = false) => ({
    isClosed: () => closed,
    url: () => route,
  });
  let observed = false;
  const timeline = {
    ...page('file:///index.html#/timeline'),
    getByRole: (role, { name }) => ({
      waitFor: async () => {
        assert.equal(role, 'button');
        assert.equal(name, 'Attack 行');
        observed = true;
      },
    }),
  };
  await waitForPackageTimeline({
    windows: () => [page('#/timeline', true), page('about:blank'), timeline],
  });
  assert.equal(observed, true);
  await assert.rejects(
    waitForPackageTimeline({
      windows: () => [{
        ...timeline,
        getByRole: () => ({ waitFor: async () => { throw new Error('missing row'); } }),
      }],
    }),
    /missing row/,
  );
});

test('document diagnostics forward only fixed checkpoint names', () => {
  assert.equal(lastDocumentStep('close-drop\nremaining-timeline\n'), 'remaining-timeline');
  assert.equal(lastDocumentStep('remaining-main /private\nclose-unknown'), undefined);
  assert.equal(lastDocumentStep('first-run\nfile:///path'), 'first-run');
});

test('missing renderer or playlist bridge stops the flow before any click', async () => {
  const events = [];
  await assert.rejects(finishFirstRun({
    waitForURL: async () => {},
    bringToFront: async () => {},
    waitForFunction: async () => { throw new Error('launcher unavailable'); },
    getByRole: () => events.push('premature action'),
  }), /launcher unavailable/);
  assert.deepEqual(events, []);
  assert.equal(lastDocumentStep('launcher-mount\ntutorial-persist\n'), 'tutorial-persist');
  assert.equal(lastDocumentStep('tutorial-click /private\nlauncher-mountX'), undefined);
});

test('timings contain only known operations and bounded integer milliseconds', () => {
  const clocks = ['CLOCK launcher-mount ms=106', 'CLOCK paint-dual ms=211000'];
  assert.deepEqual(documentTimings([
    ...clocks, 'CLOCK tutorial-click ms=7 /private', 'CLOCK file ms=24',
    'CLOCK launcher-focus ms=2.5', 'CLOCK samples-dual ms=1000000',
  ].join('\n')), clocks);
  assert.equal(documentTimings((clocks[0] + '\n').repeat(20)).length, 16);
});
