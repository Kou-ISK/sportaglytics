import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'playwright/test';

export async function reviewFlagsDesktop({
  root,
  initial,
  openWindow,
  stop,
  readTimeline,
  windows,
}) {
  const source = join(root, 'Review.stcw');
  const bytes = JSON.stringify({
    version: 8,
    layout: {
      id: 'review',
      name: 'Scenes',
      canvasWidth: 300,
      canvasHeight: 100,
      buttons: [
        {
          id: 'movie',
          name: 'Evidence',
          type: 'movie',
          x: 10,
          y: 10,
          width: 180,
          height: 60,
          scriptSource:
            '$p = INSTANCES WHERE ROW = "Lineout"\nSHOW COUNT $p\nSHOW $p',
        },
      ],
    },
  });
  await writeFile(source, bytes);
  const profile = join(root, 'profile');
  await mkdir(profile, { recursive: true });
  await writeFile(
    join(profile, 'settings.json'),
    JSON.stringify({
      reviewFlags: {
        enabled: true,
        flags: [{ name: 'Review A', key: 'Shift+J' }, { name: 'Review B' }],
      },
    }),
  );
  const { main, code } = await openWindow(source);
  const skip = main.getByRole('button', { name: 'チュートリアルを閉じる' });
  await skip.click();
  await expect(skip).toBeHidden();
  await code.getByRole('button', { name: 'コード', exact: true }).click();
  const movie = code.locator('[data-code-window-button="movie"]');
  await expect(movie.locator('output')).toHaveText('2');
  await movie.click();
  await main.bringToFront();
  const click = main.getByRole('button', { name: /Review B/ });
  await expect(click).toBeVisible();
  await main.keyboard.press('Space');
  await main.waitForFunction(
    () => document.querySelector('#video_0 video')?.paused,
  );
  await main.keyboard.press('Shift+J');
  await expect(main.getByText('⚑ Review A', { exact: true })).toBeVisible();
  await click.click();
  await main.getByRole('button', { name: 'レビューを終了' }).click();
  const expected = structuredClone(initial.instances);
  expected[0].reviewFlags = ['Review A', 'Review B'];
  await expect
    .poll(async () => (await readTimeline()).instances)
    .toEqual(expected);
  await stop();
  await openWindow(source);
  const timeline = windows().find((p) => p.url().endsWith('#/timeline'));
  await expect(
    timeline.getByTestId('timeline-instance-scene-1'),
  ).toHaveAccessibleName(/Review A.*Review B/);
  await expect(
    timeline.getByTestId('timeline-instance-scene-2'),
  ).not.toHaveAccessibleName(/Review A|Review B/);
  await stop();
  assert.deepEqual((await readTimeline()).instances, expected);
  assert.equal(await readFile(source, 'utf8'), bytes);
  console.log(
    'PASS Make Movie, player flag hotkey and click, original intervals and cold reopen',
  );
}
