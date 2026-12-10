import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { expect } from 'playwright/test';

export async function verifyStatisticalDashboard(app, analysis, work) {
  const source = path.join(work, 'Existing.stad');
  const output = path.join(work, 'Export.stad');
  const name = 'Synthetic saved analysis';
  const widget = {
    id: 'action-count',
    title: 'Review by action',
    metric: 'count',
    chartType: 'bar',
    primaryAxis: { type: 'action' },
    seriesEnabled: false,
    seriesAxis: { type: 'team' },
    colSpan: 6,
  };
  const dashboard = { id: 'saved-match-review', name, widgets: [widget] };
  const document = JSON.stringify({ version: 1, dashboard }, null, 2);
  await fs.mkdir(source);
  await fs.writeFile(path.join(source, 'dashboard.json'), document);

  await analysis
    .getByRole('tab', { name: 'ダッシュボード', exact: true })
    .click();
  // Replace only the two native pickers in the isolated test process.
  await app.evaluate(
    ({ dialog }, paths) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [paths.source],
      });
      dialog.showSaveDialog = async () => ({
        canceled: false,
        filePath: paths.output,
      });
    },
    { source, output },
  );
  await analysis.getByRole('button', { name: '管理', exact: true }).click();
  await analysis
    .getByRole('menuitem', { name: 'インポート', exact: true })
    .click();
  await expect(
    analysis.getByRole('combobox').filter({ hasText: name }),
  ).toBeVisible();
  await expect(analysis.getByText(widget.title, { exact: true })).toBeVisible();
  await analysis.reload();
  await analysis
    .getByRole('tab', { name: 'ダッシュボード', exact: true })
    .click();
  await expect(
    analysis.getByRole('combobox').filter({ hasText: name }),
  ).toBeVisible();
  await analysis.getByRole('button', { name: '管理', exact: true }).click();
  await analysis
    .getByRole('menuitem', { name: 'エクスポート', exact: true })
    .click();
  const saved = path.join(output, 'dashboard.json');
  await expect
    .poll(() =>
      fs.stat(saved).then(
        (s) => s.size,
        () => 0,
      ),
    )
    .toBeGreaterThan(0);
  const result = JSON.parse(await fs.readFile(saved, 'utf8'));
  assert.equal(result.version, 1);
  assert.equal(result.dashboard.name, name);
  assert.equal(result.dashboard.id, dashboard.id);
  assert.equal(result.dashboard.widgets.length, 1);
  const [exported] = result.dashboard.widgets;
  for (const [key, value] of Object.entries(widget)) {
    assert.deepEqual(exported[key], value, key);
  }
  assert.equal(
    await fs.readFile(path.join(source, 'dashboard.json'), 'utf8'),
    document,
  );
  console.log(
    'Existing .stad imported, selected after reload and exported with its ID and widgets; original unchanged.',
  );
}
