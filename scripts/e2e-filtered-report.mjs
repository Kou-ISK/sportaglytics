import { waitForPlaylistCommit } from './e2e-report-playlist.mjs';
import { isDeepStrictEqual } from 'node:util';
import { mediaStep } from './e2e-media-progress.mjs';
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
  await verifyPlaylist({ desktop, main, page, root, until, result, name: 'Filtered' });
  const phase = card('By phase');
  await expect(phase).toContainText('同じ場面にグループ「Play」あり');
  await review(main, phase.getByRole('button', { name: '場面を再生' }), 2, [4, 6]);
  await verifyPlaylist({ desktop, main, page, root, until, result: phase, name: 'Grouped' });
  const comparison = card('Against passes');
  await expect(comparison.locator('output')).toHaveText('3');
  await expect(comparison.locator('output')).toHaveCSS('color', 'rgb(0, 255, 0)');
  const alternative = comparison.locator('details');
  await expect(alternative.locator('summary')).toContainText('比較したラベル「Pass」 · 2件');
  await alternative.locator('summary').click();
  await alternative.getByRole('button', { name: '元の場面を確認' }).click();
  await expect(alternative).toContainText('1 / 2 · Scrum · 4.00〜6.00 秒');
  await alternative.getByRole('button', { name: '次へ', exact: true }).click();
  await expect(alternative).toContainText('2 / 2 · Scrum · 7.00〜9.00 秒');
  await review(main, alternative.getByRole('button', { name: '場面を再生' }), 2, [4, 6]);
  await verifyPlaylist({ desktop, main, page, root, until, result: alternative, name: 'Comparison' });
}

async function verifyPlaylist({ desktop, main, page, root, until, result, name }) {
  const destination = join(root, name + '.stpl');
  await fs.mkdir(destination);
  const file = join(destination, 'playlist.json');
  await fs.writeFile(file, JSON.stringify({
    id: name.toLowerCase(), name, type: 'reference',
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
  await expect(clips.first()).toContainText('元 #2 Scrum');
  await expect(clips.last()).toContainText('元 #3 Scrum');
  await focusShortcutWindow(desktop, playlist, until);
  await clips.first().click();
  await playlist.keyboard.press(primaryModifier + '+s');
  mediaStep('playlist-save');
  await waitForPlaylistCommit(desktop, playlist, destination, async () => {
    const { items } = JSON.parse(await fs.readFile(file, 'utf8'));
    return isDeepStrictEqual(
      items.map(item => [item.timelineItemId, item.startTime, item.endTime, item.sourceInstanceNumber]),
      [['second', 4, 6, 2], ['unselected', 7, 9, 3]],
    );
  });
  mediaStep('playlist-close');
  await Promise.all([playlist.waitForEvent('close'), playlist.close()]);
  if (name === 'Filtered') {
    await main.evaluate(dir => window.electronAPI.playlist.loadPlaylistFile(dir), destination);
    await until(() => Boolean(find() && find() !== playlist), 'saved reference playlist');
    const reopened = find();
    const saved = reopened.getByTestId(/^organizer-clip-/);
    await expect(saved.first()).toContainText('元 #2 Scrum');
    await expect(saved.last()).toContainText('元 #3 Scrum');
    await focusShortcutWindow(desktop, reopened, until);
    await saved.first().click();
    const overlay = reopened.getByRole('group', { name: '映像の場面テキスト' });
    await expect(overlay).toHaveCount(0);
    await reopened.getByTestId('playlist-review-area').hover({ position: { x: 30, y: 30 } });
    await reopened.getByRole('button', { name: '場面テキストを表示' }).click();
    await expect(overlay).toContainText('Play: Pass');
    await expect(overlay).toContainText('second');
    await saved.last().click();
    await expect(overlay).toContainText('unselected');
    await expect(overlay).not.toContainText('second');
    await Promise.all([reopened.waitForEvent('close'), reopened.close()]);
    console.log('PASS Organizer: source row numbers survive filtering and reopening');
  }
  await focusShortcutWindow(desktop, page, until);
  console.log('PASS ' + name.toLowerCase() + ' Report: confirmed video and exact saved playlist IDs and intervals');
}
