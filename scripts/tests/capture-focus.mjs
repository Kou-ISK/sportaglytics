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
    browserWindow: async () => {
      lookups++;
      return { evaluate: fn => fn(win), dispose: () => { disposals++; } };
    },
    evaluate: (fn, arg) => fn({BrowserWindow: {fromId: id => id === win.id && win}}, arg),
  };
  const start = performance.timeOrigin;
  let domFocus = true, replace = false;
  const page = {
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
