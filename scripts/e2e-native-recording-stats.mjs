import assert from 'node:assert/strict';
import { expect } from 'playwright/test';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';

// Read the committed package, not the renderer totals. The previous
// open/linked/stop sequence populated these rows on the same timeline.
export async function verifyStats(open, options) {
  const { desktop, until, readTimeline, capture, reopenCopy } = options;
  const stats = await open({
    ...options,
    name: 'Stats',
    copyName: 'Stats copy.stcw',
  });
  const { page, button } = stats;
  const saved = (await readTimeline()).instances;
  const rows = (name) => saved.filter((row) => row.actionName === name);
  const seconds = (name) =>
    rows(name).reduce((n, row) => n + (row.endTime - row.startTime), 0);
  const labels = (items) => items.flatMap((row) => row.labels ?? []);
  const phase = labels(saved).filter((item) => item.group === 'Phase');
  const left = seconds('Open phase'),
    right = seconds('Mark point');
  assert.ok(
    left > 0 && right > 0 && rows('Entry').length && rows('Drive').length,
  );
  const percent = (s) => Math.round((s / (left + right)) * 100) + '%';
  const elapsed = Math.round(seconds('Pursuit'));
  assert.ok(elapsed < 3600);
  const time =
    '0:' +
    String(Math.floor(elapsed / 60)).padStart(2, '0') +
    ':' +
    String(elapsed % 60).padStart(2, '0');
  const groupHits = labels(saved).filter(
    (item) => item.group === 'State' && item.name === 'Checked',
  ).length;
  const flags = rows('Flag');
  assert.ok(flags.length);
  const hits = labels(flags).filter((l) => l.name === 'Inside').length;
  const share = Math.round((hits * 100) / flags.length) + '%';
  const expected = [
    ['w', share],
    ['u', rows('Entry').length],
    [
      'g',
      labels(rows('Drive')).filter((item) => item.name === 'Checked').length,
    ],
    ['t', time],
    ['k', percent(left)],
    ['l', percent(right)],
    ['i', groupHits],
    ['o', phase.length],
    [
      'p',
      saved.filter((row) => row.labels?.some((item) => item.group === 'Phase'))
        .length,
    ],
  ];
  const mode = (name) => page.getByRole('button', { name, exact: true });
  const clock = mode('Capture（収録時刻で記録）');
  if (capture) {
    await clock.click();
    await expect(clock).toHaveAttribute('aria-pressed', 'true');
  }
  for (const [key, value] of expected)
    await expect(button(key).locator('output')).toHaveText(String(value));
  await focusShortcutWindow(desktop, page, until);
  // A pending interval must not contribute to committed metrics.
  const state = button('x').locator('output');
  await expect(state).toHaveText('0');
  await page.keyboard.press('u');
  await expect(state).toHaveText('1');
  await page.keyboard.press('w');
  await expect(button('w')).toHaveAttribute(
    'data-code-window-recording',
    'true',
  );
  await expect(button('w').locator('output')).toHaveText(share);
  await page.keyboard.press('t');
  await expect(button('t')).toHaveAttribute(
    'data-code-window-recording',
    'true',
  );
  await button('k').click();
  await expect(button('k')).toHaveAttribute(
    'data-code-window-recording',
    'true',
  );
  await expect(button('t').locator('output')).toHaveText(time);
  await expect(button('k').locator('output')).toHaveText(percent(left));
  await mode('記録中のコードをすべて取り消す').click();
  await expect(state).toHaveText('0');
  for (const key of ['u', 't', 'k', 'w'])
    await expect(button(key)).not.toHaveAttribute(
      'data-code-window-recording',
      'true',
    );
  assert.deepEqual((await readTimeline()).instances, saved);
  let committed = saved;
  // A miss changes only the denominator. During Capture the playhead
  // remains paused, so the interval must follow the independent clock.
  const recorded = options.at === 4;
  let added;
  if (recorded || capture) {
    assert.equal(share, '100%');
    if (recorded) await options.seek(5.5);
    const low = capture ? (await capture()).elapsedSeconds - 0.5 : 5.46;
    await button('w').click();
    await expect(button('w')).toHaveAttribute(
      'data-code-window-recording',
      'true',
    );
    if (capture) {
      const start = (await capture()).elapsedSeconds;
      await until(
        async () => (await capture()).elapsedSeconds >= start + 0.5,
        'advance Capture on a paused frame',
      );
    } else await options.seek(6.5);
    await focusShortcutWindow(desktop, page, until);
    await page.keyboard.press('w');
    await expect(button('w')).not.toHaveAttribute(
      'data-code-window-recording',
      'true',
    );
    const high = capture ? (await capture()).elapsedSeconds + 0.1 : 6.54;
    await until(
      async () => (await readTimeline())?.instances.length === saved.length + 1,
      'one new denominator interval',
    );
    committed = (await readTimeline()).instances;
    added = committed.find((row) => !saved.some((item) => item.id === row.id));
    assert.equal(added?.actionName, 'Flag');
    assert.deepEqual(added.labels ?? [], []);
    assert.ok(
      added.startTime >= low &&
        added.endTime <= high &&
        added.startTime < added.endTime,
    );
    if (recorded)
      assert.ok(
        Math.abs(added.startTime - 5.5) < 0.04 &&
          Math.abs(added.endTime - 6.5) < 0.04,
      );
    assert.deepEqual(
      committed.filter((row) => row !== added),
      saved,
    );
    const updated = Math.round((hits * 100) / (flags.length + 1)) + '%';
    await expect(button('w').locator('output')).toHaveText(updated);
    console.log(
      'PASS label percentage after unlabelled interval',
      capture ? 'Capture' : 'recorded',
      updated,
    );
  }
  if (capture) {
    await clock.click();
    await expect(clock).toHaveAttribute('aria-pressed', 'false');
  } else {
    await mode('Report').click();
    const region = (name) => page.getByRole('region', { name, exact: true });
    const rate = region('Flag');
    const population = committed.filter((row) => row.actionName === 'Flag');
    await expect(rate.locator('output').first()).toHaveText(
      recorded ? '50%' : share,
    );
    const numerator = rate.getByRole('group', { name: '分子の根拠' });
    const denominator = rate.getByRole('group', { name: '分母の根拠' });
    await denominator.locator('summary').click();
    for (const [group, rows] of [
      [
        numerator,
        flags.filter((row) => row.labels?.some((l) => l.name === 'Inside')),
      ],
      [denominator, population],
    ]) {
      await expect(group).toContainText('行「Flag」 · ' + rows.length + '件');
      await group.getByRole('button', { name: '元の場面を確認' }).click();
      await expect(group).toContainText('1 / ' + rows.length + ' · Flag');
      await expect(
        group.getByRole('button', { name: '場面を再生' }),
      ).toBeEnabled();
      await expect(
        group.getByRole('button', { name: 'プレイリストに追加' }),
      ).toBeEnabled();
    }
    if (recorded) {
      await denominator
        .getByRole('button', { name: '次へ', exact: true })
        .click();
      await expect(denominator).toContainText(
        '2 / 2 · Flag · ' +
          added.startTime.toFixed(2) +
          '〜' +
          added.endTime.toFixed(2) +
          ' 秒',
      );
      await expect(
        numerator.getByRole('button', { name: '次へ', exact: true }),
      ).toBeDisabled();
    }
    await expect(region('Pursuit').locator('output')).toHaveText(time);
    await expect(region('Open phase').locator('output')).toHaveText(
      percent(left),
    );
    await expect(region('Occurrences')).toContainText(
      'グループ「State」内のラベル「Checked」 · 延べ' + groupHits + '件',
    );
    await mode('コード').click();
    if (!reopenCopy) await stats.saveCopy(until);
  }
  assert.deepEqual((await readTimeline()).instances, committed);
  await stats.unchanged();
  console.log(
    'PASS committed Code stats, ID labels, occurrences, timer and two duration shares',
    capture ? 'Capture' : options.at,
    reopenCopy ? 'copy' : 'archive',
    share,
  );
  return added;
}
