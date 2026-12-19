import { expect } from 'playwright/test';
import fs from 'node:fs/promises';
import { join } from 'node:path';
import { primaryModifier } from './e2e-platform.mjs';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';
import { review } from './e2e-observe-report.mjs';

export async function verifyFilteredReport({ desktop, page, cold, root, until }) {
  const card = name => page.getByRole('region', { name, exact: true });
  await expect(card('Filtered')).toContainText('行「Scrum」 · 2件');
  await expect(card('Filtered')).toContainText('ラベル「Pass」 かつ 「Other」');
  const result = card('Review');
  await expect(result).toContainText('Report 専用');
  await expect(result).toContainText('行「Scrum」 · 2件');
  await expect(result).toContainText('開始 >= 4 秒');
  await expect(result).toContainText('開始 <= 7 秒');
  // A cold app has only one package owner, independent of the Find test's
  // deliberately duplicated scene IDs in the other package.
  if (!cold) return;
  const main = await desktop.firstWindow();
  await review(main, result.getByRole('button', { name: '場面を再生' }), 2, [4, 6]);
  const destination = join(root, 'Filtered.stpl');
  await fs.mkdir(destination);
  const file = join(destination, 'playlist.json');
  await fs.writeFile(file, JSON.stringify({
    id: 'filtered', name: 'Filtered', type: 'reference',
    createdAt: 1, updatedAt: 1, schemaVersion: 2, rows: [], items: [],
  }));
  await main.evaluate(dir => window.electronAPI.playlist.loadPlaylistFile(dir), destination);
  const find = () => desktop.windows().find(p => p.url().endsWith('#/playlist'));
  await until(() => Boolean(find()), 'reference playlist window');
  const playlist = find();
  await playlist.getByTestId('playlist-organizer').waitFor();
  await result.getByRole('button', { name: 'プレイリストに追加' }).click();
  const clips = playlist.getByTestId(/^organizer-clip-/);
  await expect(clips).toHaveCount(2);
  await focusShortcutWindow(desktop, playlist, until);
  await clips.first().click();
  await playlist.keyboard.press(primaryModifier + '+s');
  await expect.poll(async () => JSON.parse(await fs.readFile(file, 'utf8')).items
    .map(item => [item.timelineItemId, item.startTime, item.endTime]))
    .toEqual([['second', 4, 6], ['unselected', 7, 9]]);
  await playlist.close();
  await focusShortcutWindow(desktop, page, until);
  console.log('PASS filtered Report: confirmed video and exact saved playlist IDs and intervals');
}
