import assert from 'node:assert/strict';

export async function verifyLabelRateReport({ app, analysis, main, route }) {
  await main.evaluate(() => window.electronAPI.codingPanelWindow.openWindow());
  const codingPanel = await route('#/coding-panel');
  await codingPanel.getByRole('button', { name: '成功率レポートを開く' }).click();
  await analysis.getByRole('tab', { name: '成功率レポート', selected: true }).waitFor();
  await analysis.getByRole('combobox', { name: '集計する行' }).click();
  await analysis.getByRole('option', { name: 'Red / Lineout 1', exact: true }).click();
  await analysis.getByRole('combobox', { name: '成功条件（すべてのラベル）' }).click();
  await analysis.getByRole('option', { name: '結果 / 成功', exact: true }).click();
  await analysis.getByRole('option', { name: '位置 / 前方', exact: true }).click();
  await analysis.keyboard.press('Escape');
  await analysis.getByText('成功率 50%（5 / 10場面）', { exact: true }).waitFor();
  await analysis.getByRole('button', { name: '該当クリップを再生' }).click();
  await main.getByText('映像レビュー 1 / 5', { exact: true }).waitFor();
  await main.waitForFunction(() => {
    const video = document.querySelector('#video_0 video');
    return video && !video.paused && video.videoWidth > 0;
  });
  await main.getByRole('button', { name: 'レビューを終了' }).click();
  // Earlier independent assertions left saved control playlists open. Use a fresh destination.
  for (const page of app.windows().filter((view) => view.url().includes('#/playlist'))) {
    const closed = page.waitForEvent('close');
    await (await app.browserWindow(page)).evaluate((window) => window.destroy());
    await closed;
  }
  await analysis.getByRole('button', { name: '該当クリップをプレイリストに追加' }).click();
  const playlist = await route('#/playlist');
  const clips = playlist.getByTestId(/^organizer-clip-/);
  await clips.nth(4).waitFor();
  assert.equal(await clips.count(), 5);
  console.log('Lineout report: 5/10, two grouped conditions, video review and five playlist clips passed.');
}
