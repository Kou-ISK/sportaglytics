// Standalone control. No Electron app or user profile is involved.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { isStableScrumMenu } from '../scrum-menu-readiness.mjs';

export async function verifyScrumMenuControl(page) {
  await page.setContent(`
    <label id="field">Results</label>
    <button role="combobox" aria-labelledby="field" aria-expanded="true" aria-controls="choices"></button>
    <div><ul role="listbox" id="choices" aria-labelledby="field">
      <li role="option">One</li>
    </ul></div>
  `);
  const list = page.getByRole('listbox', { name: 'Results', exact: true });
  const stable = () => list.evaluateAll(isStableScrumMenu, 'field');
  assert.equal(await stable(), true);
  await list.evaluate(node => {
    const animation = node.parentElement.animate(
      [{ transform: 'scale(0.9)' }, { transform: 'scale(1)' }],
      { duration: 1000, iterations: Infinity },
    );
    // Capture what the previous observer awaited before cancelling it.
    window.cancelled = animation.finished.then(() => 'finished', error => error.name);
  });
  assert.equal(await stable(), false);
  const reason = await list.evaluate(node => {
    const paper = node.parentElement;
    paper.getAnimations()[0].cancel();
    const replacement = paper.cloneNode(true);
    paper.replaceWith(replacement);
    replacement.animate([{ opacity: 1 }, { opacity: 1 }], { duration: 1000, iterations: Infinity });
    return window.cancelled;
  });
  assert.equal(reason, 'AbortError');
  assert.equal(await stable(), false);
  await list.evaluate(node => node.parentElement.getAnimations()[0].cancel());
  assert.equal(await stable(), true);
  await page.getByRole('combobox').evaluate(node => node.setAttribute('aria-expanded', 'false'));
  assert.equal(await stable(), false);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const browser = await chromium.launch({
    executablePath: process.argv[2] ?? '/usr/bin/chromium',
    chromiumSandbox: true,
  });
  try {
    await verifyScrumMenuControl(await browser.newPage());
    console.log('Scrum listbox: cancellation, replacement, stable and closed controls passed');
  } finally {
    await browser.close();
  }
}
