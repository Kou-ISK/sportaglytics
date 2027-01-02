import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { expect } from 'playwright/test';
import { openTimelineFind } from './e2e-front-timeline-find.mjs';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';

const search = (page) =>
  page.getByRole('textbox', { name: '行名・ラベル・ノートを検索' });
const count = (page, n) =>
  expect(page.getByRole('status')).toHaveText(n + ' / 6 件');
const choose = (page, name, label) =>
  page.getByRole('combobox', { name, exact: true }).selectOption({ label });
const close = (page) => Promise.all([page.waitForEvent('close'), page.close()]);
const active = (timeline) =>
  timeline.locator('[data-timeline-item-id][aria-pressed="true"]');
const selected = (timeline, id) =>
  expect(active(timeline)).toHaveAttribute('data-timeline-item-id', id);

async function fromPanel(app, panel, until) {
  await focusShortcutWindow(app, panel, until);
  const ready = app.waitForEvent('window', {
    predicate: async (p) => {
      await p.waitForLoadState('domcontentloaded');
      return p.url().endsWith('#/find');
    },
    timeout: 15000,
  });
  const [find] = await Promise.all([
    ready,
    panel.keyboard.press('ControlOrMeta+f'),
  ]);
  await search(find).waitFor();
  return find;
}

export async function verifyGroupedFind({
  app,
  timeline,
  panel,
  match,
  root,
  until,
  at,
  add,
  label,
  status,
}) {
  const file = path.join(match, 'timeline.json');
  const before = await fs.readFile(file, 'utf8');
  // Only the unobstructed panel should receive Find. Composition and text
  // editing are not commands, even with a saved label shortcut.
  await focusShortcutWindow(app, panel, until);
  await panel.evaluate(() => {
    const input = document.createElement('input');
    input.id = 'fixture-text';
    document.body.append(input);
    input.focus();
  });
  const field = panel.locator('#fixture-text');
  await field.press('ControlOrMeta+f');
  await field.press('g');
  await expect(field).toHaveValue('g');
  await field.evaluate((input) => input.remove());
  const accepted = await panel.evaluate(() =>
    document.body.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'f',
        code: 'KeyF',
        bubbles: true,
        cancelable: true,
        metaKey: navigator.platform.includes('Mac'),
        ctrlKey: !navigator.platform.includes('Mac'),
        isComposing: true,
      }),
    ),
  );
  assert.ok(accepted);
  assert.ok(!app.windows().some((page) => page.url().endsWith('#/find')));
  let find = await fromPanel(app, panel, until);
  await search(find).fill('Pass');
  const pending = async () => {
    await choose(find, 'ラベルで絞り込み', 'Check / Pass');
    await count(find, 3);
    await choose(find, 'AND 条件を追加 1', 'Play / Pass');
    await count(find, 1);
    await find.getByRole('button', { name: '除外に変更 Play / Pass' }).click();
    await count(find, 2);
  };
  await pending();
  await choose(find, 'OR 条件を追加', 'Decision / Won');
  await count(find, 5); // Free text still applies to every OR branch.
  await find.getByRole('button', { name: 'ラベル条件をクリア' }).click();
  await pending();
  await close(find);
  find = await openTimelineFind(app, timeline, true);
  await expect(search(find)).toHaveValue('Pass');
  await count(find, 2);
  await find.getByRole('button', { name: '含むに変更 Play / Pass' }).waitFor();
  assert.equal(await fs.readFile(file, 'utf8'), before);

  // Choosing a Find result supersedes the #597 row cursor. A correction can
  // remove a match; the next result needs a new, explicit selection.
  await find
    .getByRole('list', { name: '場面検索の結果' })
    .getByRole('button')
    .first()
    .click();
  await selected(timeline, 'other');
  await expect(status).toHaveCount(0);
  await at(6);
  await focusShortcutWindow(app, panel, until);
  await label.click();
  await add('other');
  await count(find, 1);
  await selected(timeline, 'other');
  await close(find);
  find = await fromPanel(app, panel, until);
  await count(find, 1);
  await expect(search(find)).toHaveValue('Pass');
  await search(find).press('Enter');
  await selected(timeline, 'last');
  await at(10);
  await focusShortcutWindow(app, panel, until);
  await panel.keyboard.press('g');
  await add('last');
  await count(find, 0);
  await close(find);

  // Same IDs and labels, independent package, different playback intervals.
  const saved = await fs.readFile(file, 'utf8');
  const other = path.join(root, 'Grouped-second.stpkg');
  await fs.cp(match, other, { recursive: true });
  const second = JSON.parse(before);
  const scene = second.instances.find((i) => i.id === 'other');
  scene.startTime = 2;
  scene.endTime = 3;
  scene.memo = '別試合だけ';
  const secondFile = path.join(other, 'timeline.json');
  await fs.writeFile(secondFile, JSON.stringify(second));
  const existing = new Set(app.windows());
  const nextTimeline = app.waitForEvent('window', {
    predicate: async (page) => {
      await page.waitForLoadState('domcontentloaded');
      return !existing.has(page) && page.url().endsWith('#/timeline');
    },
  });
  // Attach both handlers before dispatch. Otherwise an IPC rejection can
  // leave the window waiter unobserved until teardown hides the first error.
  const [owner] = await Promise.all([
    nextTimeline,
    app.evaluate(
      ({ app }, file) => app.emit('open-file', { preventDefault() {} }, file),
      other,
    ),
  ]);
  const next = await openTimelineFind(app, owner);
  await expect(search(next)).toHaveValue('');
  await count(next, 6);
  await search(next).fill('別試合だけ');
  await count(next, 1);
  await search(next).press('Enter');
  await selected(owner, 'other');
  await selected(timeline, 'last');
  await at(10);
  await close(next);
  const reopened = await fromPanel(app, panel, until);
  await count(reopened, 0);
  await expect(search(reopened)).toHaveValue('Pass');
  await search(reopened).press('Escape');
  await count(reopened, 6);
  await close(reopened);
  assert.equal(await fs.readFile(file, 'utf8'), saved);
  assert.equal(await fs.readFile(secondFile, 'utf8'), JSON.stringify(second));
  console.log(
    'Find: Code Window, grouped AND/OR/NOT, draft reopen, correction by click and key, two owners sharing IDs passed',
  );
}
