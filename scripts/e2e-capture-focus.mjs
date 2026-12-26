import assert from 'node:assert/strict';

// A series of gestures in the same opened capture panel has one owner.
// Resolve the Playwright target once, before the first gesture. Keep no
// remote handles. Never search by title, URL, or the last focused window.
const panels = new WeakMap();

export async function bindCapturePanel(desktop, page) {
  assert.ok(!panels.has(page), 'capture panel already bound');
  const handle = await desktop.browserWindow(page);
  try {
    const identity = await handle.evaluate(win => ({
      id: win.id, contents: win.webContents.id,
    }));
    const origin = await page.evaluate(() => performance.timeOrigin);
    assert.ok(Number.isFinite(origin) && Number.isInteger(identity.id) &&
      Number.isInteger(identity.contents), 'capture panel has no identity');
    const panel = { desktop, identity, origin, failed: false };
    page.once('crash', () => { panel.failed = true; });
    panels.set(page, panel);
  } finally {
    await handle.dispose();
  }
}

export async function focusBoundCapturePanel(desktop, page, until) {
  const panel = panels.get(page);
  if (!panel) return false;
  const checkPage = () => assert.ok(
    desktop === panel.desktop && !panel.failed && !page.isClosed(),
    'capture shortcut panel crashed, closed or changed owner',
  );
  const native = (activate) => desktop.evaluate(({ BrowserWindow }, target) => {
    const win = BrowserWindow.fromId(target.id);
    if (!win || win.isDestroyed() || win.webContents.isDestroyed() ||
        win.webContents.id !== target.contents || win.webContents.isCrashed())
      throw Error('capture shortcut window or renderer lost');
    if (target.activate) win.focus();
    return win.isFocused();
  }, { ...panel.identity, activate });
  checkPage();
  await native(true);
  await until(() => native(false), 'shortcut window has native focus');
  await page.waitForFunction(start => {
    if (performance.timeOrigin !== start) throw Error('capture panel document replaced');
    return document.hasFocus();
  }, panel.origin);
  checkPage();
  return true;
}
