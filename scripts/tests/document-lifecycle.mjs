import assert from 'node:assert/strict';
import test from 'node:test';
import {
  finishFirstRun,
  lastDocumentStep,
  waitForPackageTimeline,
} from '../e2e-document-lifecycle.mjs';

test('fresh launcher is ready only after tutorial dismissal and persistence', async () => {
  const events = [];
  await finishFirstRun({
    getByRole: (role, { name }) => ({
      click: () => events.push([role, name]),
      waitFor: (options) => events.push(options?.state ?? name),
    }),
    waitForFunction: () => events.push('persisted'),
  });
  assert.deepEqual(events, [
    ['button', 'スキップ'], 'hidden', 'persisted', '分析を開始',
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
