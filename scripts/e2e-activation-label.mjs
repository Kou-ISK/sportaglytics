import assert from 'node:assert/strict';
import { expect } from 'playwright/test';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';

export const concurrentLabels = [
  { group: 'Zone', name: 'North' },
  { group: 'Phase', name: 'Open' },
  { group: '', name: 'Review' },
];
export const pairedReview = [{ group: 'Pair phase', name: 'Review Pair' }, ...concurrentLabels];
export const soloReview = [{ group: 'Solo phase', name: 'Review Solo' }, concurrentLabels[0]];
export const soloLabels = [{ group: 'Check', name: 'Seen' }, concurrentLabels[0]];

// The same native Code is opened twice while a second Code stays open.
// The latter receives one copy per tracking ID. A solo run checks both false guards.
export async function verifyActivationLabel({ controls, desktop, until, readTimeline, seek, at, capture }) {
  const { button, page } = controls;
  const before = (await readTimeline()).instances;
  const marker = button('U');
  const parent = button('i');
  const follow = button('D');
  const review = button('K');
  const reviewTitle = (pattern) => expect(review).toHaveAttribute('title', pattern);
  await reviewTitle(/条件待ち/);
  const waiting = () => expect(follow).toHaveAttribute('title', /条件待ち/);
  await waiting();
  await expect(marker).toHaveAttribute('title', /#pilot の記録開始待ち/);
  await expect(marker).toHaveAttribute('title', /開始時に記録中のコードに追加：Zone \/ North/);
  const press = async (key) => {
    await focusShortcutWindow(desktop, page, until);
    await page.keyboard.press(key);
  };
  const waitFor = async (item, on) => until(() => item.evaluate((node, expected) =>
    (node.dataset.codeWindowRecording === 'true') === expected, on), 'tracked recording ' + on);
  await marker.click();
  await waitFor(marker, true);
  await expect(marker.locator('output')).toHaveText('North');
  await expect(follow).toHaveAttribute('title', /Seen/);
  await reviewTitle(/Review Solo/);
  await press('Shift+K');
  await page.getByRole('button', { name: '記録中のコードをすべて取り消す' }).click();
  await waitFor(marker, false);
  await expect(marker.locator('output')).toHaveCount(0);
  await waiting();
  assert.deepEqual((await readTimeline()).instances, before);

  const now = async () => (await capture()).elapsedSeconds;
  const start = capture ? await now() : at - 3;
  let previous = start - 0.5;
  // Retain only synthetic event timing and routing flags. No key text or document content.
  const trace = capture && await marker.evaluateHandle(el => {
    const events = [];
    const observe = e => events.push({
      type: e.type, focused: document.hasFocus(), shift: e.shiftKey, repeat: e.repeat,
      handled: e.defaultPrevented, active: el.dataset.codeWindowRecording === 'true',
      status: document.querySelector('[aria-label="記録の基準時刻"]')?.textContent,
      at: Math.round(e.timeStamp), handledAt: Math.round(performance.now()),
    });
    for (const type of ['keydown', 'keyup', 'click']) window.addEventListener(type, observe);
    return () => {
      for (const type of ['keydown', 'keyup', 'click']) window.removeEventListener(type, observe);
      return events;
    };
  });
  const act = async (step, item, key, on) => {
    const time = start + step * 0.5;
    if (capture) await until(async () => (await now()) >= Math.max(time, previous + 0.25), 'advancing tracked clock');
    else await seek(time);
    const lo = capture ? await now() - 0.5 : time - 0.04;
    if (key) await press(key);
    else await item.click();
    try {
      await waitFor(item, on);
    } catch (error) {
      if (trace) {
        const tick = await capture().catch(() => null);
        const rows = (await readTimeline().catch(() => null))?.instances;
        console.error('Tracked transition failure', JSON.stringify({
          step, on, lo, elapsed: tick?.elapsedSeconds, phase: tick?.phase,
          fresh: rows?.filter(c => !before.some(x => x.id === c.id)).map(c => [c.startTime, c.endTime]),
          events: await trace.evaluate(read => read()).catch(() => null),
        }));
      }
      throw error;
    }
    if (capture) previous = await now();
    return [lo, capture ? previous + 0.1 : time + 0.04];
  };
  const opened = await act(0, parent, null, true);
  await expect(marker).toHaveAttribute('title', /Phase \/ Open（#pilot 記録中）/);
  await expect(marker).toHaveAttribute('title', /グループなし \/ Review/);
  await waiting();
  await press('Shift+D'); // A different Code is open. This must not label it.
  await reviewTitle(/条件待ち/);
  await press('Shift+K');
  const first = await act(1, marker, 'Shift+U', true);
  await expect(marker.locator('output')).toHaveText('North');
  await reviewTitle(/Review Pair/);
  const firstEnd = await act(2, marker, null, false);
  await reviewTitle(/条件待ち/);
  await press('Shift+K');
  const second = await act(3, marker, null, true);
  await reviewTitle(/Review Pair/);
  await review.click();
  const secondEnd = await act(4, marker, 'Shift+U', false);
  const end = await act(5, parent, 'i', false);
  await expect(marker).toHaveAttribute('title', /#pilot の記録開始待ち/);
  const alone = await act(6, marker, 'Shift+U', true);
  await expect(follow).toHaveAttribute('title', /Seen/);
  await press('Shift+D');
  const aloneEnd = await act(7, marker, null, false);
  await waiting();
  await press('Shift+D');
  // Reverse the order. The script owner is already on when the
  // independent code starts. Rendering an active guard is not a write.
  const early = await act(8, marker, null, true);
  await reviewTitle(/Review Solo/);
  await press('Shift+K');
  const late = await act(9, parent, 'i', true);
  await expect(marker).toHaveAttribute('title', /#pilot 記録中/);
  await reviewTitle(/Review Pair/);
  const earlyEnd = await act(10, marker, 'Shift+U', false);
  await reviewTitle(/条件待ち/);
  await press('Shift+K');
  const lateEnd = await act(11, parent, null, false);
  if (trace) {
    const events = await trace.evaluate(read => read());
    console.log('Capture tracking gestures', events.length, 'max dispatch ms',
      Math.max(...events.map(e => e.handledAt - e.at)));
    await trace.dispose();
  }
  await reviewTitle(/条件待ち/);
  await press('Shift+K');
  await until(async () => (await readTimeline()).instances.length === before.length + 6,
    'six completed intervals with conditional labels');
  const saved = (await readTimeline()).instances;
  const fresh = saved.filter(item => !before.some(old => old.id === item.id));
  assert.deepEqual(saved.filter(item => !fresh.includes(item)), before);
  assert.equal(new Set(fresh.map(item => item.id)).size, 6);
  const marks = fresh.filter(c => c.actionName === 'Marker').sort((a, b) => a.startTime - b.startTime);
  const parents = fresh.filter(c => c.actionName === 'Pitch').sort((a, b) => a.startTime - b.startTime);
  assert.equal(marks.length, 4);
  assert.equal(parents.length, 2);
  for (const [clip, lead, from, to] of [
    [marks[0], 0, first, firstEnd], [marks[1], 0, second, secondEnd],
    [marks[2], 0, alone, aloneEnd],
    [parents[0], 0.375, opened, end],
    [marks[3], 0, early, earlyEnd],
    [parents[1], 0.375, late, lateEnd],
  ]) {
    assert.ok(clip && clip.startTime < clip.endTime &&
      clip.startTime + lead >= from[0] && clip.startTime + lead <= from[1] &&
      clip.endTime >= to[0] && clip.endTime <= to[1], JSON.stringify({ clip, from, to }));
    if (clip === marks[3]) assert.deepEqual(clip.labels, soloReview);
    else if (clip === parents[0] || clip === marks[1]) assert.deepEqual(clip.labels, pairedReview);
    else if (clip === parents[1]) assert.deepEqual(clip.labels ?? [], []);
    else assert.deepEqual(clip.labels, clip === marks[2] ? soloLabels : concurrentLabels);
  }
  await controls.unchanged();
  console.log('PASS dynamic SHOW: ID value and group, key and pointer, cancellation and no stale label', capture ? 'Capture' : 'playhead ' + at);
  console.log('PASS tracked ADD LABEL, cancel, key and click', capture ? 'Capture' : 'playhead ' + at);
  console.log('PASS grouped + ungrouped AND, dependent label on solo Code, false guards after Stop');
  console.log('PASS conditional labels: parent first vs script first, no retroactive writes');
  console.log('PASS button output values: named and SHOW sources, state aliases and tracked groups', capture ? 'Capture' : 'playhead ' + at);
  return fresh;
}
