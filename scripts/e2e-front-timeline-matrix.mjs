import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { expect } from 'playwright/test';

export async function openMatrix(app, timeline, existing) {
  const waiting =
    existing ??
    app.waitForEvent('window', {
      predicate: async (page) => {
        await page.waitForLoadState('domcontentloaded');
        return page.url().endsWith('#/analysis');
      },
    });
  await timeline
    .getByRole('button', { name: 'Matrix を開く', exact: true })
    .click();
  const matrix = await waiting;
  await matrix
    .getByRole('tab', { name: 'クロス集計', selected: true })
    .waitFor();
  return matrix;
}

export async function verifySecondPackageMatrix(
  app,
  first,
  firstTimeline,
  original,
  work,
) {
  const other = path.join(work, 'Other-match.stpkg');
  await fs.cp(original, other, { recursive: true });
  await fs.writeFile(
    path.join(other, 'timeline.json'),
    JSON.stringify({ version: 2, rows: [], instances: [] }),
  );
  const existing = new Set(app.windows());
  await app.evaluate(
    ({ app: native }, file) =>
      native.emit('open-file', { preventDefault() {} }, file),
    other,
  );
  await expect
    .poll(
      () =>
        app
          .windows()
          .filter((p) => p.url().endsWith('#/timeline') && !existing.has(p))
          .length,
    )
    .toBe(1);
  const timeline = app
    .windows()
    .find((p) => p.url().endsWith('#/timeline') && !existing.has(p));
  const matrix = await openMatrix(app, timeline);
  assert.notEqual(first, matrix);
  await matrix
    .getByText('クロス集計を表示するにはタイムラインを作成してください。', {
      exact: true,
    })
    .waitFor();
  await openMatrix(app, firstTimeline, first);
  await first.getByText('対象データ数: 240 / 240', { exact: true }).waitFor();
  assert.equal(
    await matrix.getByRole('button', { name: /、行の映像を再生/ }).count(),
    0,
  );
  console.log(
    'Matrix: separate package and empty state stayed scoped to their own timelines',
  );
}

export async function useActionAxes(matrix) {
  await matrix.getByRole('button', { name: '軸設定を変更' }).click();
  for (const axis of ['行軸', '列軸']) {
    await matrix.locator('[id="' + axis + '-type-select"]').click();
    await matrix
      .getByRole('option', { name: 'アクション', exact: true })
      .click();
  }
  await matrix.keyboard.press('Escape');
}
