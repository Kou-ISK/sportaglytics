import assert from 'node:assert/strict';

// A series of gestures in the same opened capture panel has one owner.
// Resolve the Playwright target once, before the first gesture. Keep no
// remote handles. Never search by title, URL, or the last focused window.
const panels = new WeakMap();

export async function bindCapturePanel(desktop, page) {
  assert.ok(!panels.has(page), 'capture panel already bound');
  const session = await page.context().newCDPSession(page);
  let targetId;
  try {
    ({ targetInfo: { targetId } } = await session.send('Target.getTargetInfo'));
    assert.ok(typeof targetId === 'string' && targetId, 'missing page target');
  } finally {
    await session.detach();
  }
  // Resolve the exact Chromium target in a single main-process evaluation.
  // No BrowserWindow JSHandle crosses a protocol round trip.
  const identity = await desktop.evaluate(({ webContents, BrowserWindow }, target) => {
    const contents = webContents.fromDevToolsTargetId(target);
    const win = contents && BrowserWindow.fromWebContents(contents);
    if (!win || win.isDestroyed() || win.webContents !== contents ||
        contents.isDestroyed() || contents.isCrashed())
      throw Error('capture window missing at bind');
    return { id: win.id, contents: contents.id };
  }, targetId);
  const origin = await page.evaluate(() => performance.timeOrigin);
  assert.ok(Number.isFinite(origin) && Number.isInteger(identity.id) &&
    Number.isInteger(identity.contents), 'capture panel has no identity');
  const panel = { desktop, identity, origin, failed: false };
  page.once('crash', () => { panel.failed = true; });
  panels.set(page, panel);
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
  // A navigation cannot inherit the shortcut, even inside the same window.
  const current = await page.evaluate(() => performance.timeOrigin);
  assert.equal(current === panel.origin, true, 'capture panel document replaced');
  await native(true);
  await until(() => native(false), 'shortcut window has native focus');
  await page.waitForFunction(start => {
    if (performance.timeOrigin !== start) throw Error('capture panel document replaced');
    return document.hasFocus();
  }, panel.origin);
  checkPage();
  // The OS must still own focus after the document check. Do not refocus
  // or retry a failed probe, even when the Playwright page is still open.
  assert.ok(await native(false), 'capture shortcut lost native focus');
  console.log('Capture shortcut: original page, window and renderer; document and native focus confirmed');
  return true;
}
