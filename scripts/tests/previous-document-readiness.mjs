import assert from 'node:assert/strict';
import { test } from 'node:test';
import { preparePreviousDocument } from '../macos/previous-document-readiness.mjs';

function visit({ firstLaunch = false, saved = 'true', fail, closed = false } = {}) {
  const steps = [];
  const events = [];
  const observations = [];
  const dialog = {};
  const failure = Error('private path and error');
  function record(event) {
    events.push(event);
    if (event === fail) throw failure;
  }
  const main = {
    isClosed: () => closed,
    async waitForURL(matches, options) {
      assert.equal(options.waitUntil, 'domcontentloaded');
      for (const url of ['about:blank', 'file:///app/index.html#/timeline',
        'https://example.invalid/index.html', 'file:///app/other.html'])
        assert.equal(matches(new URL(url)), false);
      assert.ok(matches(new URL('file:///Some%20App/app.asar/index.html')));
      record('ready');
    },
    getByRole(role, { name, exact }) {
      assert.equal(role, 'button');
      assert.equal(exact, true);
      if (name === 'スキップ') return { click: async () => record('skip') };
      assert.equal(name, 'パッケージを開く');
      return {
        waitFor: async ({ state }) => {
          assert.equal(state, 'visible');
          record('visible');
        },
        click: async () => record('open'),
      };
    },
    async waitForFunction(check) {
      record('storage');
      const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
      const storage = Object.freeze({
        getItem(key) {
          assert.equal(key, 'sportaglytics-onboarding-completed');
          return saved;
        },
      });
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
      try {
        if (check() !== true) throw failure;
      } finally {
        if (original) Object.defineProperty(globalThis, 'localStorage', original);
        else delete globalThis.localStorage;
      }
    },
    evaluate: async () => 'private path and error',
  };
  const app = {
    process: () => ({ exitCode: null, signalCode: null }),
    firstWindow: async () => main,
    evaluate: async (inject, folder) => {
      record('dialog');
      inject({ dialog }, folder);
    },
  };
  const start = () => preparePreviousDocument({
    app, firstLaunch, pkg: 'synthetic.stpkg',
    checkpoint: step => steps.push(step),
    observe: info => observations.push(info),
  });
  return { start, steps, events, observations, failure, dialog };
}

test('wait for the main document and visible Open button; skip only on the first visit', async () => {
  for (const firstLaunch of [true, false]) {
    const { start, events, dialog } = visit({ firstLaunch });
    const { open } = await start();
    await open.click();
    assert.deepEqual(events, ['ready', ...(firstLaunch ? ['skip'] : []), 'storage', 'visible', 'dialog', 'open']);
    assert.deepEqual(await dialog.showOpenDialog(), { canceled: false, filePaths: ['synthetic.stpkg'] });
  }
});

test('no launch repairs or accepts an absent, malformed or false onboarding flag', async () => {
  for (const firstLaunch of [true, false]) {
    for (const saved of [null, 'false', true, 'TRUE', '1']) {
      const v = visit({ firstLaunch, saved });
      await assert.rejects(v.start(), error => error === v.failure);
      assert.equal(v.steps.at(-1), 'onboarding-saved');
      assert.deepEqual(v.observations, ['renderer=unavailable']);
      assert.equal(v.dialog.showOpenDialog, undefined);
    }
  }
});

test('document, button, picker and closed-window failures stay distinct and propagate', async () => {
  for (const [fail, closed, phase] of [
    ['ready', false, 'document-ready'], ['visible', false, 'open-button'],
    ['dialog', false, 'package-dialog'], ['dialog', true, 'main-exit'],
  ]) {
    const v = visit({ fail, closed });
    await assert.rejects(v.start(), error => error === v.failure);
    assert.equal(v.steps.at(-1), phase);
    assert.equal(v.events.at(-1), fail);
    assert.deepEqual(v.observations, []);
    assert.equal(v.dialog.showOpenDialog, undefined);
  }
});
