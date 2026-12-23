import { expect } from 'playwright/test';
import fs from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';

export async function verifyReportPackages({ desktop, panel, root, saved }) {
  const main=await desktop.firstWindow();
  const paused=()=>main.locator('#video_0_html5_api').evaluate(v=>v.paused);
  const paths = [];
  const snapshots = [];
  for (const title of ['First', 'Second']) {
    const path = join(root, title + '.stpkg');
    await fs.cp(join(root, 'Synthetic.stpkg'), path, { recursive: true });
    const snapshot = JSON.stringify({
      ...saved,
      instances: saved.instances.map((scene) => ({ ...scene, memo: title })),
    });
    await fs.writeFile(join(path, 'timeline.json'), snapshot);
    paths.push(path);
    snapshots.push(snapshot);
  }
  await desktop.evaluate(({ dialog }, paths) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: paths });
  }, paths);
  const click = (page, name) =>
    page.getByRole('button', { name, exact: true }).click();
  await click(panel, '別の試合を選択（複数可）');
  const selector = panel.getByRole('combobox', {
    name: '参照する試合とタイムライン',
  });
  await expect(selector).toContainText('First.stpkg');
  assert.equal(await paused(),true);
  await panel.getByText(/保存時点の集計です/).click();
  await panel.keyboard.press('Space');
  await panel.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))));
  assert.equal(await paused(),true);
  for (const title of ['First', 'Second']) {
    if (title === 'Second') {
      await selector.click();
      await panel.getByRole('option', { name: /Second\.stpkg/ }).click();
    }
    const review = panel.getByRole('region', { name: 'Review', exact: true });
    await expect(review).toContainText('行「Scrum」 · 2件');
    await expect(
      panel.getByRole('button', { name: '割当を編集' }),
    ).toBeDisabled();
    await expect(
      review.getByRole('button', { name: 'プレイリストに追加' }).first(),
    ).toBeDisabled();
    await review
      .getByRole('button', { name: '元の場面を確認' })
      .first()
      .click();
    await expect(review).toContainText(title);
    await expect(
      review.getByRole('button', { name: 'タイムラインで選択' }),
    ).toBeDisabled();
    await review
      .getByRole('button', { name: '場面を再生', exact: true })
      .first()
      .click();
    const dialog = panel.getByRole('dialog', { name: '試合の場面を再生' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(title+'.stpkg');
    await expect(dialog.locator('video')).toBeVisible();
    await expect
      .poll(() =>
        dialog
          .locator('video')
          .evaluate(
            (v, name) =>
              v.currentSrc.includes('/' + name + '.stpkg/') &&
              !v.paused &&
              v.currentTime > 0,
            title,
          ),
      )
      .toBe(true);
    await click(dialog, '閉じる');
    await expect(dialog).toHaveCount(0);
  }
  await click(panel, '参照を終了');
  await panel.getByRole('button',{name:'Report',exact:true}).click();
  await panel.keyboard.press('Space');
  await expect.poll(paused).toBe(false);
  await panel.keyboard.press('Space');
  await expect.poll(paused).toBe(true);
  for (const [index, path] of paths.entries())
    assert.equal(
      await fs.readFile(join(path, 'timeline.json'), 'utf8'),
      snapshots[index],
    );
  console.log(
    'PASS detached Reports: same IDs, isolated evidence and playback, no writes',
  );
}
