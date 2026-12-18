import assert from 'node:assert/strict';
import { writeSync } from 'node:fs';
import { expect } from 'playwright/test';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';
import { findPlaylistCheckpoint } from './macos/find-playlist-checkpoint.mjs';

export function focusFind(app, find) {
  return focusShortcutWindow(app, find, (ready) => expect.poll(ready).toBe(true));
}

// Delay the first real receiver beyond the former 500ms sender delay. Observe
// navigation in main independently of Playwright discovering the new page.
function delayPlaylist({ BrowserWindow }) {
  const state = { load: 'armed', delay: 'unknown' };
  const loadURL = BrowserWindow.prototype.loadURL;
  BrowserWindow.prototype.loadURL = function (url, ...options) {
    if (!url.includes('#/playlist')) return loadURL.call(this, url, ...options);
    BrowserWindow.prototype.loadURL = loadURL;
    state.load = 'delaying';
    const start = performance.now();
    return new Promise((resolve) => setTimeout(resolve, 1500)).then(() => {
      state.delay = Math.min(99999, Math.round(performance.now() - start));
      state.load = 'loading';
      this.webContents.once('did-navigate', (_, target) => {
        if (target.includes('#/playlist')) state.load = 'committed';
      });
      this.webContents.once('did-fail-load', (_, _code, _reason, _url, main) => {
        if (main) state.load = 'failed';
      });
      return loadURL.call(this, url, ...options);
    });
  };
  return state;
}

export async function verifyFindPlaylist({ app, timeline, find, detail, route }) {
  let stage = 'dialog';
  let sender;
  let receiver;
  try {
    await timeline.getByRole('dialog').waitFor({ state: 'hidden' });
    stage = 'focus';
    await focusFind(app, find);
    stage = 'note-ready';
    await detail.getByText('確認済み・終盤', { exact: true }).waitFor();
    stage = 'arm';
    receiver = await app.evaluateHandle(delayPlaylist);
    stage = 'menu';
    await find.getByRole('button', { name: '場面の操作', exact: true }).click();
    const item = find.getByRole('menuitem', { name: 'Playlistに追加', exact: true });
    sender = await item.evaluateHandle((element) => {
      const state = { click: 'no' };
      element.addEventListener('click', (event) => {
        if (event.isTrusted) state.click = document.hasFocus() ? 'yes' : 'unfocused';
      }, { once: true, capture: true, passive: true });
      return state;
    });
    stage = 'click';
    await item.click();
    stage = 'route';
    const playlist = await route('#/playlist');
    stage = 'delivery';
    await playlist.getByTestId(/^organizer-clip-/).first().click();
    stage = 'note';
    const note = playlist.getByRole('textbox', { name: 'クリップのノート' });
    await note.waitFor();
    assert.equal(await note.inputValue(), '確認済み・終盤');
    stage = 'evidence';
    assert.equal((await sender.jsonValue()).click, 'yes');
    assert.equal((await receiver.jsonValue()).load, 'committed');
    console.log('Playlist handoff verified (focused click, delayed load, committed, edited note)');
    return playlist;
  } catch (error) {
    try {
      const sent = await sender?.jsonValue().catch(() => null);
      const loaded = await receiver?.jsonValue().catch(() => null);
      const checkpoint = findPlaylistCheckpoint(
        `FAIL find-playlist ${stage} click=${sent?.click ?? 'unknown'} load=${loaded?.load ?? 'unknown'} delay_ms=${loaded?.delay ?? 'unknown'}`,
      );
      if (checkpoint && process.argv.includes('--report-find-phases')) writeSync(3, `FAIL ${checkpoint}\n`);
      else if (checkpoint) console.error('FAIL ' + checkpoint);
    } catch {
      // Preserve the operator assertion even if the renderer or descriptor closed.
    }
    throw error;
  } finally {
    await sender?.dispose().catch(() => {});
    await receiver?.dispose().catch(() => {});
  }
}
