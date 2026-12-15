import assert from 'node:assert/strict';

export async function openTimelineFind(app, timeline, menu = false, otherFind) {
  await timeline
    .getByRole('region', { name: 'タイムライン', exact: true })
    .waitFor();
  assert.equal(
    await timeline
      .getByRole('button', { name: '場面を検索', exact: true })
      .count(),
    0,
  );
  const previous = app
    .windows()
    .find((p) => p !== otherFind && p.url().endsWith('#/find'));
  const ready =
    previous ??
    app.waitForEvent('window', {
      predicate: async (p) => {
        await p.waitForLoadState('domcontentloaded');
        return p.url().endsWith('#/find');
      },
      timeout: 15000,
    });
  await timeline.bringToFront();
  if (menu) {
    const owner = await app.browserWindow(timeline);
    await app.evaluate(({ Menu }, win) => {
      const item = Menu.getApplicationMenu().getMenuItemById(
        'open-front-timeline-find',
      );
      item.click(undefined, win);
    }, owner);
  } else {
    await timeline.keyboard.press('ControlOrMeta+f');
  }
  const find = await ready;
  await find
    .getByRole('textbox', { name: '行名・ラベル・ノートを検索' })
    .waitFor();
  return find;
}
