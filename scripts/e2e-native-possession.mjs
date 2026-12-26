import assert from 'node:assert/strict';
import { pushSession } from './e2e-native-push.mjs';

// Operator acceptance sequence. The fixture has explicit script receivers,
// no opaque links and no rule that opens a B possession.
export async function verifyPossession(options) {
  const { capture, at, seek, controls, until, readTimeline } = options;
  const { before: original, press, wait } = await pushSession(options, .7);
  const keyboard = !!capture || at === 10;
  // Independently finish the same-title control. A name-based route
  // would wrongly label this row or leave it running as a timer.
  const controlStart = await press(0, 'x', true, !keyboard);
  const controlEnd = await press(1, 'x', false, keyboard);
  await until(async () => (await readTimeline())?.instances.length === original.length + 1,
    'same-title control saved');
  const before = (await readTimeline()).instances;
  const control = before.find(c => !original.some(row => row.id === c.id));
  assert.equal(control.actionName, 'A PK');
  assert.deepEqual(control.labels ?? [], []);
  assert.ok(control.startTime >= controlStart[0] && control.startTime <= controlStart[1] &&
    control.endTime >= controlEnd[0] && control.endTime <= controlEnd[1]);
  assert.deepEqual(before.filter(c => c !== control), original);
  const enter = await press(2, 'u', true, keyboard);
  const penalty = await press(3, 'k', true, keyboard);
  await wait('x', false); // Same display name, different stored ID.
  const repeat = await press(4, 'k', true, !keyboard); // Non-reactive. Neither stop nor extend.
  if (!capture) await seek(at + 1.25);
  await wait('k', false);
  await wait('u', true);

  // Timestamp actual trusted input, not the arrival of the renderer reply.
  // Separate a late stimulus from incorrect reactivation or a missing save.
  const delivery = capture && await controls.button('l').evaluateHandle(node => {
    const events = [];
    const observe = event => {
      if (!event.isTrusted) return;
      events.push({
        type: event.type, at: event.timeStamp, received: performance.now(),
        focus: document.hasFocus(), hit: node.contains(event.target),
        recording: node.dataset.codeWindowRecording === 'true',
      });
    };
    window.addEventListener('keydown', observe, true);
    window.addEventListener('click', observe, true);
    return () => {
      window.removeEventListener('keydown', observe, true);
      window.removeEventListener('click', observe, true);
      return events;
    };
  });
  const lineout = await press(12, 'l', true, keyboard);
  const gain = await press(13, 'g', true, keyboard);
  await wait('u', false);
  // The later acquisition cannot inherit a label via a timer extension.
  const extension = await press(14, 'l', true, !keyboard, true);
  if (delivery) {
    const events = await delivery.evaluate(read => read());
    await delivery.dispose();
    console.log('Capture possession gestures', JSON.stringify(events));
    assert.deepEqual(events.map(e => e.type), ['keydown', 'keydown', 'click']);
    assert.ok(events.every(e => e.focus));
    assert.ok(events[2].hit && events[2].recording, 'pointer must hit the still-active Code');
    assert.ok(events[2].received - events[0].received < 3000, 'extension must arrive during Lag');
  }
  const exit = await press(15, 'g', false, !keyboard);
  if (!capture) await seek(at + 5.5);
  await wait('l', false);
  const prior = new Set(before.map(c => c.id));
  // Distinguish a missing save from a second interval after a late press.
  // Report only timing bounds and counts for the synthetic scenario.
  const bounds = { penalty, repeat, lineout, gain, extension, exit };
  let observed;
  try {
    await until(async () => {
      observed = (await readTimeline())?.instances;
      return observed?.length === before.length + 4;
    }, 'four saved possession and event intervals');
  } catch (error) {
    const intervals = observed?.filter(c => !prior.has(c.id))
      .map(c => [c.startTime, c.endTime]);
    console.error('Possession timing', JSON.stringify({
      bounds, previous: before.length, total: observed?.length, intervals,
    }));
    throw error;
  }
  const saved = (await readTimeline()).instances;
  assert.deepEqual(saved.filter(c => prior.has(c.id)), before);
  const fresh = saved.filter(c => !prior.has(c.id));
  assert.equal(new Set(fresh.map(c => c.id)).size, 4);
  const pk = [{ group: 'Restart', name: 'Penalty' }];
  const retained = [
    { group: 'Result', name: 'Retained' },
    { group: '', name: 'Own throw' },
    { group: '', name: 'Secured' },
  ];
  for (const [name, start, end, lead, lag, labels] of [
    ['A possession', enter, gain, 0, 0, [...pk, ...retained]],
    ['A PK', penalty, penalty, 2, 3, pk],
    ['A lineout', lineout, extension, .25, 3, retained],
    ['B acquisition', gain, exit, 0, 0, []],
  ]) {
    const row = fresh.find(c => c.actionName === name);
    assert.ok(row && row.startTime < row.endTime &&
      row.startTime + lead >= start[0] && row.startTime + lead <= start[1] &&
      row.endTime - lag >= end[0] && row.endTime - lag <= end[1],
    JSON.stringify({ name, start, end, row }));
    assert.deepEqual(row.labels ?? [], labels, name);
  }
  const get = name => fresh.find(c => c.actionName === name);
  assert.equal(get('A possession').endTime, get('B acquisition').startTime);
  assert.ok(Math.abs(get('A PK').endTime - get('A PK').startTime - 5) < .001);
  assert.ok(get('A lineout').endTime - get('A lineout').startTime > 3.25);
  await controls.unchanged();
  if (capture) console.log('Capture possession timing', JSON.stringify(bounds));
  console.log('PASS possession: PK, retained lineout, acquisition, timed PUSH, no extra possession',
    capture ? 'Capture' : at, keyboard ? 'keys' : 'clicks');
  return fresh;
}
