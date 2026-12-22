import assert from 'node:assert/strict';
import { expect } from 'playwright/test';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';

// Called immediately after the edited document reached disk. Don't click the
// canvas or switch modes to repair focus before sending the first Space.
export async function verifyPointerSavePlayback(desktop, panel, main, stopAt, until) {
  const movie = main.locator('#video_0_html5_api');
  const start = await movie.evaluate((v) => {
    if (!v.paused) throw Error('Expected a paused match after saving');
    return v.currentTime;
  });
  await focusShortcutWindow(desktop, panel, until);
  await panel.keyboard.press('Space');
  await until(
    () => movie.evaluate((v, t) => !v.paused && v.currentTime > t + 0.08, start),
    'first Space after pointer save plays the match',
  );
  await focusShortcutWindow(desktop, stopAt, until);
  await stopAt.keyboard.press('Space');
  await until(() => movie.evaluate((v) => v.paused), 'Space stops after focus moves');
  console.log('PASS pointer save → Space → stop in', stopAt === main ? 'player' : 'timeline');
}

// Synthetic archive, actual Electron renderer and BrowserWindow focus. These
// events are not physical keyboard input or a platform IME.
export async function verifyWorkspaceFocus({
  desktop,
  main,
  timeline,
  page,
  until,
  readTimeline,
  action,
  label,
}) {
  const movie = main.locator('#video_0_html5_api');
  const focus = (surface) => focusShortcutWindow(desktop, surface, until);
  const mode = (name) => page.getByRole('button', { name, exact: true });
  const before = await readTimeline();
  const initial = await movie.evaluate((v) => v.currentTime);
  const atRate = (paused, rate) =>
    until(
      () =>
        movie.evaluate(
          (v, [p, r]) => v.paused === p && v.playbackRate === r,
          [paused, rate],
        ),
      'paused=' + paused + ' rate=' + rate,
    );
  const seek = async (time) => {
    await timeline.evaluate(
      (time) =>
        window.electronAPI.timelineWindow.sendCommand({ type: 'seek', time }),
      time,
    );
    await until(
      () =>
        movie.evaluate(
          (v, t) =>
            v.paused && !v.seeking && Math.abs(v.currentTime - t) < 0.05,
          time,
        ),
      'paused at ' + time,
    );
  };
  const cycle = async () => {
    const start = await movie.evaluate((v) => v.currentTime);
    await page.keyboard.down('Space');
    try {
      await page.keyboard.down('Space'); // repeat
      await until(
        () =>
          movie.evaluate(
            (v, t) => !v.paused && v.currentTime > t + 0.08,
            start,
          ),
        'Space starts playback once',
      );
    } finally {
      await page.keyboard.up('Space');
    }
    await page.keyboard.press('Space');
    await atRate(true, 1);
  };

  await focus(page);
  await expect(mode('編集')).toHaveAttribute('aria-pressed', 'true');
  await seek(2);
  await page.keyboard.press(action);
  await page.keyboard.press(label);
  await cycle();
  await mode('Report').click();
  await page.keyboard.press(action);
  await cycle();
  await mode('ラベル').click();
  await mode('ラベル').click();
  await page.keyboard.press(action);
  await cycle();
  await mode('コード').click();
  await mode('コード').click();
  await cycle();
  await seek(4);
  // Playwright 1.61 emulates focus on every renderer. BrowserWindow.focus()
  // alone can leave the previous DOM focused and suppress its blur event.
  // Establish the control, then use real focus for the outgoing window.
  const session = await page.context().newCDPSession(page);
  try {
    await focus(page);
    await focus(timeline);
    const emulated = await page.evaluate(() => document.hasFocus());
    await session.send('Emulation.setFocusEmulationEnabled', {
      enabled: false,
    });
    await until(
      () => page.evaluate(() => !document.hasFocus()),
      'outgoing DOM really unfocused',
    );
    await focus(page);
    await page.keyboard.down('Shift');
    await page.keyboard.down('ArrowRight');
    await atRate(false, 2);
    await page.keyboard.up('Shift');
    const position = await movie.evaluate((v) => v.currentTime);
    await until(
      () =>
        movie.evaluate(
          (v, t) =>
            !v.paused && v.playbackRate === 2 && v.currentTime > t + 0.15,
          position,
        ),
      'arrow owns shuttle after Shift release',
    );
    await page.evaluate(() => {
      window.addEventListener(
        'blur',
        (event) => {
          if (event.isTrusted) document.body.dataset.workspaceBlur = 'trusted';
        },
        { once: true },
      );
    });
    await focus(timeline);
    await until(
      () =>
        page.evaluate(
          () =>
            !document.hasFocus() &&
            document.body.dataset.workspaceBlur === 'trusted',
        ),
      'Code Window delivered a trusted blur to the renderer',
    );
    await atRate(true, 1);
    console.log(
      'PASS shuttle blur: background DOM focused by default=' +
        emulated +
        ', native blur delivered and restored paused 1x',
    );
  } finally {
    await page.keyboard.up('ArrowRight');
    await page.keyboard.up('Shift');
    await session.detach();
  }
  await focus(page);
  // A composition interval without per-key isComposing must not start a
  // recording, label the previous instance, or touch playback.
  await page.evaluate(() => {
    const target = document.activeElement;
    target.dispatchEvent(
      new CompositionEvent('compositionstart', { bubbles: true }),
    );
  });
  await page.keyboard.press(action);
  await page.keyboard.press(label);
  await page.keyboard.press('Space');
  await page.evaluate(() => {
    document.activeElement.dispatchEvent(
      new CompositionEvent('compositionend', { bubbles: true }),
    );
  });
  await expect(page.locator('[data-code-window-recording="true"]')).toHaveCount(
    0,
  );
  await atRate(true, 1);
  await cycle();
  await seek(initial);
  assert.deepEqual((await readTimeline()).instances, before.instances);
  console.log(
    'PASS workspace focus: first Edit, Report, repeated Label and Code, Space, modified arrow release, blur, synthetic composition, unchanged instances',
  );
}
