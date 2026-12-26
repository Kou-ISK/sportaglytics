import assert from 'node:assert/strict';
import { pushSession } from './e2e-native-push.mjs';

// A title is data from an independent label, a color is an authored swatch,
// and only a Code can supply the state. The target is a fixed interval.
export async function verifyWriterPalette(options) {
  const { controls, at, capture, readTimeline, until, seek } = options;
  const { before, press, button, wait } = await pushSession(options);
  const key = !!capture || at === 10;
  const check = (title, color) => until(() => button('d').evaluate((node, expected) =>
    node.querySelector('[data-code-window-title]')?.textContent === expected.title &&
    (!expected.color || getComputedStyle(node).backgroundColor === expected.color),
  { title, color }), 'paired name and color ' + title);
  const data = controls.layout.buttons.filter(b => b.nativeOrigin?.role === 'unsupported');
  const observed = controls.layout.buttons.filter(b => b.nativeOrigin?.scriptRegularExpression === false);
  if (controls.layout.nativeDraft?.omittedScriptFields.includes('script_regular_expression')) {
    assert.equal(observed.length, controls.layout.buttons.length);
    assert.equal(data.filter(b => b.nativeOrigin.appearance?.image).length, 2);
  }
  if (data.length) {
    assert.equal(data.length, 4);
    for (const ref of data) {
      assert.equal(ref.nativeOrigin.shortcut, undefined);
      await controls.page.locator('[data-code-window-button="' + ref.id + '"]').click();
    }
    assert.deepEqual((await readTimeline()).instances, before);
  }
  const expected = [];
  await check('');
  for (const [n, trigger, name, title, color, keyboard] of [
    [0, 's', 'First run', 'View North!', 'rgb(255, 204, 0)', key],
    [14, 'm', 'Second run', 'View South!', 'rgb(0, 51, 255)', !key],
  ]) {
    const begin = await press(n, trigger, true, !keyboard);
    await check(title, color);
    const event = await press(n + 4, 'd', true, keyboard);
    const end = await press(n + 5, trigger, false, keyboard);
    await check(title, color);
    if (!capture) await seek(at - 3 + (n + 4) * .375 + 3.25);
    await wait('d', false);
    await check('');
    expected.push([name, begin, end, n || observed.length ? [] : [{group:'Run', name:data.length ? 'Via North' : 'First'}]], [title, event]);
  }
  await until(async () => (await readTimeline())?.instances.length === before.length + 4,
    'two trigger codes and two timed rows');
  const saved = (await readTimeline()).instances;
  const prior = new Set(before.map(c => c.id));
  assert.deepEqual(saved.filter(c => prior.has(c.id)), before);
  const fresh = saved.filter(c => !prior.has(c.id));
  assert.equal(new Set(fresh.map(c => c.id)).size, 4);
  for (const [name, begin, end, labels] of expected) {
    const row = fresh.find(c => c.actionName === name);
    assert.ok(row && row.startTime < row.endTime, name);
    const start = row.startTime + (end ? 0 : 2);
    assert.ok(start >= begin[0] && start <= begin[1], name);
    if (end) assert.ok(row.endTime >= end[0] && row.endTime <= end[1], name);
    else assert.ok(Math.abs(row.endTime - start - 3) < .001, name);
    assert.deepEqual(row.labels ?? [], labels ?? []);
  }
  await controls.unchanged();
  console.log(observed.length ? 'PASS flagged image names:' : data.length ? 'PASS read-only data:' : 'PASS writer palette:', ' both titles, colors, lead, lag, label and original bytes', capture ? 'Capture' : at);
  return fresh;
}
