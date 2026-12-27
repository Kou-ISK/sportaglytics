import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bindCapturePanel, focusBoundCapturePanel } from '../e2e-capture-focus.mjs';

test('binds a single capture panel across key operations and fails closed on loss of its identity', async () => {
  let lookups = 0, disposals = 0, requests = 0, checks = 0;
  let crash, closed = false, focused = true;
  const contents = { id: 11, isDestroyed: () => false, isCrashed: () => false };
  const win = { id: 7, webContents: contents, isDestroyed: () => false,
    isFocused: () => focused, focus: () => { requests++; } };
  const desktop = {
    evaluate: (fn, arg) => fn({
      webContents: { fromDevToolsTargetId: target => target === 'capture' && contents },
      BrowserWindow: {
        fromWebContents: wc => wc === contents && win,
        fromId: id => id === win.id && win,
      },
    }, arg),
  };
  const start = performance.timeOrigin;
  let domFocus = true, replace = false;
  const page = {
    context: () => ({ newCDPSession: async target => {
      assert.equal(target, page);
      lookups++;
      return {
        send: async method => {
          assert.equal(method, 'Target.getTargetInfo');
          return { targetInfo: { targetId: 'capture' } };
        },
        detach: async () => { disposals++; },
      };
    } }),
    evaluate: fn => fn(), once: (_, fn) => { crash = fn; }, isClosed: () => closed,
    waitForFunction: (fn, origin) => {
      assert.equal(origin, start, 'document');
      const saved = Object.getOwnPropertyDescriptor(globalThis, 'document');
      Object.defineProperty(globalThis, 'document', {
        configurable: true, value: { hasFocus: () => domFocus },
      });
      try {
        assert.ok(fn(replace ? origin + 1 : origin), 'DOM focus');
        checks++;
      } finally {
        if (saved) Object.defineProperty(globalThis, 'document', saved);
        else delete globalThis.document;
      }
    },
  };
  const focus = () => focusBoundCapturePanel(desktop, page, async probe => {
    assert.ok(await probe(), 'native focus');
  });
  assert.equal(await focus(), false);
  await bindCapturePanel(desktop, page);
  assert.equal(await focus(), true);
  assert.equal(await focus(), true);
  assert.deepEqual([lookups,disposals,requests,checks],[1,1,2,2]);
  // A destroyed main-process evaluation must not fall back to the
  // active window. It must also never trigger a second focus request.
  const evaluate = desktop.evaluate;
  let probes = 0;
  desktop.evaluate = (fn, arg) => {
    if (!arg.activate) {
      probes++;
      throw Error('synthetic focus probe failed');
    }
    return evaluate(fn, arg);
  };
  await assert.rejects(focus, /synthetic focus probe failed/);
  assert.deepEqual([lookups, disposals, requests, probes, checks], [1, 1, 3, 1, 2]);
  desktop.evaluate = evaluate;
  win.id++;
  await assert.rejects(focus, /window or renderer lost/);
  win.id--;
  contents.id++;
  await assert.rejects(focus, /window or renderer lost/);
  contents.id--;
  focused = false;
  await assert.rejects(focus, /native focus/);
  focused = true;
  domFocus = false;
  await assert.rejects(focus, /DOM focus/);
  domFocus = true;
  replace = true;
  await assert.rejects(focus, /document replaced/);
  replace = false;
  closed = true;
  await assert.rejects(focus, /closed/);
  closed = false;
  crash();
  await assert.rejects(focus, /crashed/);
  assert.equal(lookups, 1);
});

test('releases the session on failed binding and never selects an unrelated window', async () => {
  let detached = false;
  const page = {
    context: () => ({ newCDPSession: async () => ({
      send: async () => { throw Error('target lost'); },
      detach: async () => { detached = true; },
    }) }),
  };
  await assert.rejects(bindCapturePanel({}, page), /target lost/);
  assert.ok(detached);
});
