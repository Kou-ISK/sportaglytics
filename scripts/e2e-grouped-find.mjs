import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { openTimelineFind } from './e2e-front-timeline-find.mjs';

export function seedGroupedFind(document) {
  const win = { group: '判定', name: '獲得' };
  const left = { group: '方向', name: '左' };
  document.instances = document.instances.slice(0, 4);
  document.instances.forEach((item, i) => {
    item.labels = [
      [win, win, left],
      [{ group: '別判定', name: '獲得' }, left],
      [win],
      [{ group: '種別', name: '切替' }],
    ][i];
  });
}

const search = (page) =>
  page.getByRole('textbox', { name: '行名・ラベル・ノートを検索' });
const count = async (page, n) =>
  page
    .getByRole('status')
    .filter({ hasText: n + ' / 4' })
    .waitFor();
const choose = async (page, name, label) =>
  page.getByRole('combobox', { name, exact: true }).selectOption({ label });
async function close(page) {
  await Promise.all([page.waitForEvent('close'), page.close()]);
}

export async function verifyGroupedFind(app, timeline, main, source, work) {
  const file = path.join(source, 'timeline.json');
  const before = await fs.readFile(file, 'utf8');
  let find = await openTimelineFind(app, timeline, true);
  await search(find).fill('合成ノート');
  await choose(find, 'ラベルで絞り込み', '判定 / 獲得');
  await count(find, 2);
  await choose(find, 'AND 条件を追加 1', '方向 / 左');
  await count(find, 1);
  await choose(find, 'OR 条件を追加', '種別 / 切替');
  await count(find, 2);
  await find.getByRole('button', { name: '除外に変更 方向 / 左' }).click();
  await search(find).press('Enter');
  await main.waitForFunction(
    () => Math.abs(document.querySelector('video').currentTime - 11) < 0.05,
  );
  await timeline
    .locator('[data-timeline-item-id="instance-2"][aria-pressed="true"]')
    .waitFor();
  await close(find);
  find = await openTimelineFind(app, timeline);
  assert.equal(await search(find).inputValue(), '合成ノート');
  await find.getByRole('button', { name: '含むに変更 方向 / 左' }).waitFor();
  await count(find, 2);

  // Same clip IDs, independent package, different playback intervals.
  const other = path.join(work, 'Grouped-second.stpkg');
  await fs.cp(source, other, { recursive: true });
  const second = JSON.parse(before);
  second.instances[0].startTime = 26;
  second.instances[0].endTime = 28;
  second.instances[0].memo = '別試合だけ';
  const secondFile = path.join(other, 'timeline.json');
  await fs.writeFile(secondFile, JSON.stringify(second));
  const existing = new Set(app.windows());
  const nextTimeline = app.waitForEvent('window', {
    predicate: async (page) => {
      await page.waitForLoadState('domcontentloaded');
      return !existing.has(page) && page.url().endsWith('#/timeline');
    },
  });
  await app.evaluate(
    ({ app: native }, file) =>
      native.emit('open-file', { preventDefault() {} }, file),
    other,
  );
  const owner = await nextTimeline;
  const secondMain = app
    .windows()
    .find(
      (page) =>
        !existing.has(page) &&
        new URL(page.url()).pathname === new URL(main.url()).pathname &&
        !new URL(page.url()).hash,
    );
  assert.ok(secondMain, 'Expected an independent player for the second match');
  const next = await openTimelineFind(app, owner, false, find);
  assert.notEqual(next, find);
  assert.equal(await search(next).inputValue(), '');
  await count(next, 4);
  await search(next).fill('別試合だけ');
  await count(next, 1);
  await search(next).press('Enter');
  await secondMain.waitForFunction(
    () => Math.abs(document.querySelector('video')?.currentTime - 26) < 0.05,
  );
  await owner
    .locator('[data-timeline-item-id="instance-0"][aria-pressed="true"]')
    .waitFor();
  await timeline
    .locator('[data-timeline-item-id="instance-2"][aria-pressed="true"]')
    .waitFor();
  assert.ok(
    await main.evaluate(
      () => Math.abs(document.querySelector('video').currentTime - 11) < 0.05,
    ),
  );
  await count(find, 2);
  assert.equal(await search(find).inputValue(), '合成ノート');
  await close(find);
  const reopened = await openTimelineFind(app, timeline, false, next);
  await count(reopened, 2);
  assert.equal(await search(reopened).inputValue(), '合成ノート');
  await count(next, 1);
  assert.equal(await search(next).inputValue(), '別試合だけ');
  await close(next);
  assert.equal(await fs.readFile(file, 'utf8'), before);
  assert.equal(await fs.readFile(secondFile, 'utf8'), JSON.stringify(second));
  console.log(
    'Find: exact grouped labels, AND/OR/NOT, draft reopen, two owners sharing clip IDs, unchanged timelines',
  );
}
