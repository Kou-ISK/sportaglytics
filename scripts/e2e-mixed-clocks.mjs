import assert from 'node:assert/strict';
import { readFile, copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'playwright/test';
import { authorMixed, linkedPosition } from './e2e-mixed-authoring.mjs';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';
import { bindCapturePanel, closeCapturePanel } from './e2e-capture-focus.mjs';

// Enter through the real menu after the monitored playback and initial pair.
// Retain the recording until the input is interrupted, then explicitly opt in
// to the restored clock and finish the final pair by stopping the capture.
export async function mixedClocks({
  desktop,
  main,
  timeline,
  root,
  pkg,
  seek,
  code,
}) {
  const until = (check, message) =>
    expect.poll(check, { message, timeout: 10000 }).toBe(true);
  await closeCapturePanel(desktop, code, until);
  await bindCapturePanel(desktop, main);
  await bindCapturePanel(desktop, timeline);
  async function openFile(path) {
    await focusShortcutWindow(desktop, main, until);
    const opened = desktop.waitForEvent('window', { timeout: 15000 });
    const [page] = await Promise.all([
      opened,
      desktop.evaluate(({ dialog, Menu }, file) => {
        dialog.showOpenDialog = async () => ({
          canceled: false,
          filePaths: [file],
        });
        dialog.showSaveDialog = async () => ({ canceled: true });
        Menu.getApplicationMenu()
          .getMenuItemById('open-code-window-file')
          .click();
      }, path),
    ]);
    await page.getByRole('button', { name: 'コード', exact: true }).click();
    await bindCapturePanel(desktop, page);
    return page;
  }
  const { copy, local, unchanged, bytes } = await authorMixed({
    desktop,
    root,
    openFile,
    until,
  });
  const primary = await openFile(copy);
  let page = primary;
  const sideFile = join(root, 'side.stcw');
  async function openSide() {
    // Same button IDs and shortcuts. No edits or hotkey remapping.
    await copyFile(copy, sideFile);
    await desktop.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [file],
      });
    }, sideFile);
    const opened = desktop.waitForEvent('window', { timeout: 15000 });
    [page] = await Promise.all([opened, button('記録窓を追加').click()]);
    await expect(page.getByText(/^追加の記録窓「/)).toBeVisible();
    await button('コード').click();
    await bindCapturePanel(desktop, page);
  }
  const control = (i) =>
    page.locator('[data-code-window-button="' + local[i].id + '"]');
  const active = (i) =>
    expect(control(i)).toHaveAttribute('data-code-window-recording', 'true');
  const inactive = (i) =>
    expect(control(i)).not.toHaveAttribute(
      'data-code-window-recording',
      'true',
    );
  const button = (name) => page.getByRole('button', { name, exact: true });
  const clock = () => button('Capture（収録時刻で記録）');
  const ready = async () => {
    await clock().click();
    await expect(clock()).toHaveAttribute('aria-pressed', 'true');
    await expect(
      page.getByRole('status', { name: '記録の基準時刻' }),
    ).toHaveText('収録時刻で記録中');
  };
  const press = async (p, key) => {
    await focusShortcutWindow(desktop, p, until);
    await p.keyboard.press(key);
  };
  const disk = async () => {
    const doc = JSON.parse(await readFile(join(pkg, 'timeline.json'), 'utf8'));
    return doc.version === 3
      ? doc.timelines.find((t) => t.name === doc.active).document.instances
      : doc.instances;
  };
  const before = await disk();
  const rows = async (n) => {
    await until(async () => {
      try {
        return (await disk()).length === before.length + n;
      } catch (e) {
        if (e instanceof SyntaxError) return false;
        throw e;
      }
    }, 'exact mixed interval count ' + n);
    const all = await disk();
    assert.deepEqual(all.slice(0, before.length), before);
    return all.slice(before.length);
  };
  const cancel = async () => {
    await button('記録中のコードをすべて取り消す').click();
    await inactive(0);
    await inactive(1);
    await control(4).click();
    await inactive(5);
  };
  const elapsed = () =>
    main.evaluate(
      async () =>
        (await window.electronAPI.liveCapture.getCodingClock())?.elapsedSeconds,
    );
  const tick = async () => {
    const at = await elapsed();
    assert.ok(Number.isFinite(at));
    await until(
      async () => (await elapsed()) > at + 0.45,
      'advancing capture clock',
    );
  };
  const labels = [
    { group: 'Opening', name: 'New' },
    { group: 'Result', name: 'Won' },
  ];
  for (const live of [false, true]) {
    if (live) {
      await openSide();
      await ready();
    }
    await press(page, 'j');
    await active(0);
    await active(1);
    if (live) {
      const phase = primary.locator(
        '[data-code-window-button="' + local[0].id + '"]',
      );
      await expect(phase).not.toHaveAttribute(
        'data-code-window-recording',
        'true',
      );
      await press(timeline, 'j');
      await expect(phase).toHaveAttribute('data-code-window-recording', 'true');
      await primary
        .getByRole('button', { name: '記録中のコードをすべて取り消す' })
        .click();
      await expect(phase).not.toHaveAttribute(
        'data-code-window-recording',
        'true',
      );
      await active(0);
      await active(1);
    }
    await cancel();
    await rows(live ? 4 : 0);
    const move = async (time) => {
      if (live) return seek(time);
      const previous = await linkedPosition(page);
      await seek(time);
      await expect.poll(() => linkedPosition(page)).toBeGreaterThan(previous);
    };
    await move(1);
    await control(2).click();
    await active(2);
    if (live) await tick();
    await move(2);
    await press(live ? page : timeline, 'j');
    await active(0);
    await active(1);
    await inactive(2);
    if (live) await tick();
    await move(4);
    if (live) await control(4).click();
    else await press(page, 'k');
    await active(5);
    await inactive(1);
    await active(0);
    if (live) await tick();
    await move(5);
    await control(5).click();
    await inactive(5);
    if (live) await tick();
    await move(6);
    await press(page, 'j');
    await inactive(0);
    const [rest, event, follow, phase] = (await rows(live ? 8 : 4)).slice(-4);
    assert.deepEqual(
      [rest, event, follow, phase].map((r) => r.actionName),
      ['Local rest', 'Local event', 'Local follow', 'Local phase'],
    );
    assert.equal(rest.endTime, phase.startTime);
    assert.equal(event.startTime, phase.startTime);
    assert.equal(event.endTime, follow.startTime);
    assert.deepEqual(event.labels, labels);
    for (const r of [rest, follow, phase]) assert.deepEqual(r.labels ?? [], []);
    const times = [
      rest.startTime,
      phase.startTime,
      event.endTime,
      follow.endTime,
      phase.endTime,
    ];
    if (live) {
      assert.ok(times[0] > 20 && times.every((t, i) => !i || t > times[i - 1]));
      assert.ok(times[4] <= (await elapsed()));
    } else {
      assert.deepEqual(times, [1, 2, 4, 5, 6]);
    }
    console.log('PASS mixed clocks', live ? 'capture' : 'delayed', times);
  }
  const startPair = async () => {
    await control(0).click();
    await active(0);
    await active(1);
    await tick();
  };
  await startPair();
  const checkPair = async (n) => {
    await inactive(0);
    await inactive(1);
    const list = await rows(n);
    const pair = list.slice(-2);
    assert.deepEqual(pair.map((r) => r.actionName).sort(), [
      'Local event',
      'Local phase',
    ]);
    assert.equal(pair[0].startTime, pair[1].startTime);
    assert.equal(pair[0].endTime, pair[1].endTime);
    assert.ok(pair[0].startTime > 20 && pair[0].endTime > pair[0].startTime);
    assert.deepEqual(pair.find((r) => r.actionName === 'Local event').labels, [
      labels[0],
    ]);
    return list;
  };
  return {
    async lost() {
      await checkPair(10);
      await control(0).click();
      await expect(
        page.getByRole('status', { name: '記録の基準時刻' }),
      ).toHaveText('収録時刻を確認中・入力停止');
      await inactive(0);
      await inactive(1);
      await clock().click();
      await expect(clock()).toHaveCount(0);
    },
    async resumed() {
      await ready();
      await startPair();
    },
    async stopped() {
      const list = await checkPair(12);
      await closeCapturePanel(desktop, page, until);
      await closeCapturePanel(desktop, primary, until);
      await unchanged();
      assert.deepEqual(await readFile(sideFile), bytes);
      assert.deepEqual(await readFile(copy), bytes);
      return async () => {
        assert.deepEqual(await rows(12), list);
        await unchanged();
        assert.deepEqual(await readFile(sideFile), bytes);
        assert.deepEqual(await readFile(copy), bytes);
        console.log(
          'PASS mixed clocks: loss, explicit resume, stop, 12 original intervals after restart',
        );
      };
    },
  };
}
