import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const keys = {
  Space: ['Space', ' ', false, false],
  'Control+Shift+F8': ['F8', 'F8', true, true],
  'Shift+>': ['Period', '>', false, true],
};
export async function pressHostedMacKey(desktop, page, key) {
  if (process.platform !== 'darwin' || process.env.RUNNER_ENVIRONMENT !== 'github-hosted')
    throw new Error('Physical key check requires the disposable remote Mac');
  const [code, value, control, shift] = keys[key];
  const pid = desktop.process().pid;
  assert(Number.isSafeInteger(pid) && pid > 1);
  // Playwright's bringToFront can select a renderer while a detached coding
  // window remains the OS key window. Activate the real window before input.
  const windowHandle = await desktop.browserWindow(page);
  try {
    await desktop.evaluate((_electron, owner) => owner.focus(), windowHandle);
    let ready = false;
    for (let n = 0; n < 40; n++) {
      ready = await desktop.evaluate(({ BrowserWindow }, owner) =>
        owner.isFocused() && BrowserWindow.getFocusedWindow() === owner, windowHandle);
      if (ready) break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert(ready, 'Native focus must belong to the requested window');
  } finally {
    await windowHandle.dispose();
  }
  await page.evaluate((expected) => {
    window.__hostedKey = null;
    const onKey = (event) => {
      if (event.code !== expected) return;
      window.removeEventListener('keydown', onKey, true);
      window.__hostedKey = [event.key, event.ctrlKey, event.shiftKey, event.isTrusted];
    };
    window.addEventListener('keydown', onKey, true);
  }, code);
  execFileSync(path.join(process.env.RUNNER_TEMP,'coding-key-probe'), [String(pid),key], {stdio:'inherit'});
  await page.waitForFunction(() => window.__hostedKey !== null, undefined, {timeout:3500});
  assert.deepEqual(await page.evaluate(() => window.__hostedKey), [value,control,shift,true]);
}
