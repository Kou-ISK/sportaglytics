import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { expect } from 'playwright/test';
import { bindCapturePanel, closeCapturePanel } from './e2e-capture-focus.mjs';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';

// Close only the detached view, not the package that owns the open interval.
// Recreate it via an OS delivery or a real menu click with a synthetic chooser.
// Never re-select Code or Capture to make a failed resume appear to work.
export async function resumeCodeWindow({
  desktop,
  timeline,
  controls,
  readTimeline,
  until,
  reopen,
  capture,
  at,
  seek,
  isPaused,
}) {
  const before = (await readTimeline()).instances;
  const start = capture ? (await capture()).elapsedSeconds : at - 1;
  if (!capture) await seek(start);
  const { page } = controls;
  await focusShortcutWindow(desktop, page, until);
  await page.keyboard.press('i');
  await expect(controls.button('i')).toHaveAttribute(
    'data-code-window-recording',
    'true',
  );
  const started = capture ? (await capture()).elapsedSeconds : start;
  const note = page.getByRole('button', { name: '記録中のメモ', exact: true });
  await note.click();
  const field = page.getByRole('textbox', { name: '場面のメモ' });
  await expect(field).toBeFocused();
  await field.press('i');
  await field.press('Space');
  await field.press('g');
  await expect(field).toHaveValue('i g');
  await field.press('Enter');
  await expect(note).toHaveAttribute('data-pending-note', 'true');
  await controls.unchanged();
  // Wait for both native owners to leave before opening the replacement.
  // A closed Playwright target alone does not establish that boundary.
  await closeCapturePanel(desktop, page, until);
  await focusShortcutWindow(desktop, timeline, until);
  let saved;
  const next = await reopen(async (file) => {
    saved = await fs.readFile(file);
    const opened = desktop.waitForEvent('window', { timeout: 15000 });
    if (capture) {
      await desktop.evaluate(({ Menu, dialog }, path) => {
        dialog.showOpenDialog = async () => ({
          canceled: false,
          filePaths: [path],
        });
        Menu.getApplicationMenu()
          .getMenuItemById('open-code-window-file')
          .click();
      }, file);
    } else {
      await desktop.evaluate(
        ({ app }, path) => app.emit('open-file', { preventDefault() {} }, path),
        file,
      );
    }
    const panel = await opened;
    assert.notEqual(panel, page, 'the detached panel was not replaced');
    await expect(
      panel.getByRole('button', { name: 'コード', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(
      panel.getByRole('button', { name: '記録中のメモ', exact: true }),
    ).toHaveAttribute('data-pending-note', 'true');
    if (capture)
      await expect(
        panel.getByRole('status', { name: '記録の基準時刻' }),
      ).toHaveText('収録時刻で記録中');
    // This path deliberately skips the normal openFile Code click. Bind
    // the restored document after its state is verified so later gestures
    // never carry a BrowserWindow JSHandle across inspector calls.
    await bindCapturePanel(desktop, panel);
    assert.deepEqual(await fs.readFile(file), saved);
    return panel;
  });
  await expect(next.button('i')).toHaveAttribute(
    'data-code-window-recording',
    'true',
  );
  assert.deepEqual((await readTimeline()).instances, before);
  await focusShortcutWindow(desktop, next.page, until);
  await next.page.keyboard.press('g');
  if (!capture) {
    assert.ok(await isPaused());
    await next.page.keyboard.press('Space');
    await until(
      async () => !(await isPaused()),
      'resumed panel starts playback',
    );
    await focusShortcutWindow(desktop, timeline, until);
    await timeline.keyboard.press('Space');
    await until(isPaused, 'timeline stops its own playback');
    await seek(at);
  }
  const stop = capture ? (await capture()).elapsedSeconds : at;
  await next.button('i').click();
  await expect(next.button('i')).not.toHaveAttribute(
    'data-code-window-recording',
    'true',
  );
  await until(
    async () => (await readTimeline())?.instances.length === before.length + 1,
    'one resumed interval',
  );
  const after = (await readTimeline()).instances;
  const clip = after.find((c) => !before.some((old) => old.id === c.id));
  assert.deepEqual(
    after.filter((c) => c.id !== clip.id),
    before,
  );
  assert.equal(clip.actionName, 'Pitch');
  assert.equal(clip.memo, 'i g');
  assert.deepEqual(clip.labels, [{ group: 'Play', name: 'Pass' }]);
  const tolerance = capture ? 0.5 : 0.04;
  assert.ok(
    clip.startTime + 0.375 >= start - tolerance &&
      clip.startTime + 0.375 <= started + 0.04,
  );
  assert.ok(
    clip.endTime >= stop - tolerance &&
      clip.endTime <= (capture ? (await capture()).elapsedSeconds : at) + 0.04,
  );
  await next.unchanged();
  console.log(
    'PASS resume Code Window',
    capture ? 'Capture' : 'playhead ' + at,
    clip.startTime,
    clip.endTime,
  );
  return { controls: next, clip };
}
