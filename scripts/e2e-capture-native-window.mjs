import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';
import { verifyReactiveInterval } from './e2e-native-recording-fields.mjs';

async function until(check, description) {
  const end = Date.now() + 15000;
  do {
    if (await check()) return;
    await delay(60);
  } while (Date.now() < end);
  throw new Error('Timed out: ' + description);
}

// This check runs after the existing continuous-playback measurement. No
// changes to its playback window, waiting classification or generated input.
export async function verifyCaptureNativeWindow({
  desktop, main, timeline, root, pkg, previous,
}) {
  const readTimeline = async () => {
    try {
      return JSON.parse(await fs.readFile(join(pkg, 'timeline.json'), 'utf8'));
    } catch (error) {
      if (error instanceof SyntaxError) return null;
      throw error;
    }
  };
  const capture = () => main.evaluate(() => window.electronAPI.liveCapture.getState());
  const initial = await capture();
  if (previous) {
    assert.equal(initial, null);
    await timeline.getByTestId('timeline-instance-' + previous.id).waitFor();
    assert.deepEqual(
      (await readTimeline()).instances.find((item) => item.id === previous.id),
      previous,
      'exact captured instance survives cold opening',
    );
  } else {
    assert.equal(initial?.phase, 'recording');
  }

  await timeline.evaluate(() => {
    globalThis.nativeClock = null;
    // request-sync returns a snapshot even when the paused clock isn't ticking.
    const update = ({ currentTime, isPlaying }) => {
      globalThis.nativeClock = { currentTime, isPlaying };
    };
    window.electronAPI.timelineWindow.onSync(update);
    window.electronAPI.timelineWindow.onClock(update);
    window.electronAPI.timelineWindow.sendCommand({ type: 'request-sync' });
  });
  const paused = () => timeline.evaluate(() => globalThis.nativeClock?.isPlaying === false);
  await until(() => timeline.evaluate(() => Boolean(globalThis.nativeClock)), 'package clock');
  if (!(await paused())) {
    await focusShortcutWindow(desktop, timeline, until);
    await timeline.keyboard.press('Space');
    await until(paused, 'paused before tagging');
  }

  const openFile = async (source) => {
    const panel = desktop.windows().find((page) => page.url().includes('#/coding-panel'));
    if (panel) await panel.close();
    await focusShortcutWindow(desktop, main, until);
    await desktop.evaluate(({ dialog }, filePath) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] });
      // Opening a native document must never prompt for a converted file.
      dialog.showSaveDialog = async () => ({ canceled: true });
    }, source);
    const opened = desktop.waitForEvent('window', { timeout: 15000 });
    await desktop.evaluate(({ Menu }) => {
      const item = Menu.getApplicationMenu()?.getMenuItemById('open-code-window-file');
      if (!item?.enabled) throw new Error('Code Window file menu unavailable');
      item.click();
    });
    const page = await opened;
    await page.getByRole('button', { name: 'コード', exact: true }).click();
    return page;
  };
  const clip = await verifyReactiveInterval({
    desktop, root, openFile, timeline, readTimeline, until,
    at: previous ? 16 : 10,
    isPaused: paused,
    seek: async (time) => {
      assert.ok(await paused());
      await timeline.evaluate((time) =>
        window.electronAPI.timelineWindow.sendCommand({ type: 'seek', time }), time);
      await timeline.waitForFunction((time) =>
        globalThis.nativeClock?.isPlaying === false &&
        Math.abs(globalThis.nativeClock.currentTime - time) < 0.02, time);
    },
  });
  if (previous) {
    assert.notEqual(previous.id, clip.id);
    assert.equal(clip.actionName, previous.actionName);
    assert.deepEqual(clip.labels, previous.labels, 'same file on delayed and completed clocks');
    assert.equal(await capture(), null);
  } else {
    await until(async () => {
      const state = await capture();
      assert.equal(state?.phase, 'recording');
      assert.equal(state.id, initial.id);
      return state.inputs[0].segmentCount > initial.inputs[0].segmentCount;
    }, 'capture kept growing while tagging');
  }
  return clip;
}
