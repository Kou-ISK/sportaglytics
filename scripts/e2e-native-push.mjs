import assert from 'node:assert/strict';
import { expect } from 'playwright/test';
import { timedButtonPoint, focusShortcutWindow } from './e2e-code-window-package-focus.mjs';

// Actual Code Window commands only. Both bindings live on the receiver.
// A single clock sample must account for both sides of each transition.
export async function verifyNativePush({ controls, desktop, readTimeline, until, capture, seek, at }) {
  const { page, button } = controls;
  const before = (await readTimeline()).instances;
  const wait = (key, on) => until(() => button(key).evaluate((node, expected) =>
    (node.dataset.codeWindowRecording === 'true') === expected, on), 'push ' + key + ' ' + on);
  const key = async (letter) => {
    await focusShortcutWindow(desktop, page, until);
    await page.keyboard.press(letter);
  };
  const now = async () => (await capture()).elapsedSeconds;
  let last = capture ? await now() : 0;
  const fire = async (n, id, on, keyboard) => {
    const time = at - 3 + n * 0.5;
    if (capture) await until(async () => (await now()) >= last + 0.3, 'push clock');
    else await seek(time);
    const low = capture ? await now() - 0.5 : time - 0.04;
    if (keyboard) await key(id);
    else await button(id).click();
    await wait(id, on);
    last = capture ? await now() : time;
    return [low, last + (capture ? 0.1 : 0.04)];
  };
  await expect(button('v')).toHaveAttribute('title', /条件待ち/);
  await expect(button('q')).toHaveAttribute('title', /スクリプト/);
  await key('q'); // Mixed program with an unknown command must stay inert.
  await fire(0, 'u', true, false);
  await wait('k', true);
  await wait('q', false);
  await page.getByRole('button', { name: '記録中のコードをすべて取り消す' }).click();
  await wait('k', false);
  await wait('u', false);
  await expect(button('v')).toHaveAttribute('title', /条件待ち/);
  assert.deepEqual((await readTimeline()).instances, before);

  const start = await fire(1, 'u', true, true);
  await wait('k', true);
  await wait('q', false);
  const end = await fire(2, 'u', false, false);
  await wait('k', true);
  await expect(button('v')).toHaveAttribute('title', /Noted/);
  await key('v');
  const companionEnd = await fire(3, 'k', false, true);
  await expect(button('v')).toHaveAttribute('title', /条件待ち/);
  await key('v');
  const observed = await fire(4, 'i', true, false);
  const boundary = await fire(5, 'g', true, false);
  await wait('i', false);
  const finished = await fire(6, 'g', false, true);
  const series = await fire(1, 'b', true, !capture);
  const seriesEnd = await fire(3, 'b', false, !!capture);
  await until(async () => (await readTimeline())?.instances.length === before.length + 5,
    'push intervals on disk');
  const saved = (await readTimeline()).instances;
  const fresh = saved.filter(item => !before.some(old => old.id === item.id));
  assert.deepEqual(saved.filter(item => !fresh.includes(item)), before);
  assert.equal(new Set(fresh.map(item => item.id)).size, 5);
  const get = name => fresh.find(c => c.actionName === name);
  for (const [name, from, to, lead] of [
    ['Series', series, seriesEnd, 0],
    ['Trigger', start, end, 0], ['Companion', start, companionEnd, 0.25],
    ['Observation', observed, boundary, 0], ['Boundary', boundary, finished, 0],
  ]) {
    const clip = get(name);
    assert.ok(clip && clip.startTime < clip.endTime &&
      clip.startTime + lead >= from[0] && clip.startTime + lead <= from[1] &&
      clip.endTime >= to[0] && clip.endTime <= to[1], JSON.stringify({ name, clip, from, to }));
    assert.deepEqual(clip.labels ?? [], name === 'Series' ? [{ group: 'Play', name: 'Started' }] :
      name === 'Companion' ? [{ group: 'Review', name: 'Noted' }] : []);
  }
  assert.ok(Math.abs(get('Companion').startTime + 0.25 - get('Trigger').startTime) < 0.001);
  assert.equal(get('Observation').endTime, get('Boundary').startTime);
  await controls.unchanged();
  console.log('PASS native label receiver on activation', capture ? 'Capture' : 'playhead ' + at);
  console.log('PASS native PUSH DOWN and UP, independent stop, guarded label, cancel and source bytes',
    capture ? 'Capture' : 'playhead ' + at);
  return fresh;
}

// The document spells each receiver's command out. No native edge codes,
// mapped names or dispatch calls are injected by this scenario.
export async function verifyPushGroup({ controls, desktop, readTimeline, until, capture, seek, at }) {
  const { page, button, before, wait, press } = await pushSession(
    { controls, desktop, readTimeline, until, capture, seek, at });
  const keyboard = !!capture || at > 4;
  await press(0, 'u', true, !keyboard);
  await wait('k', true);
  await wait('l', true);
  await page.getByRole('button', { name: '記録中のコードをすべて取り消す' }).click();
  for (const id of ['u', 'k', 'l']) await wait(id, false);
  assert.deepEqual((await readTimeline()).instances, before);

  const begin = await press(1, 'u', true, keyboard);
  await wait('k', true);
  await wait('l', true);
  const entry = await press(2, 'u', false, !keyboard);
  const lane = await press(3, 'k', false, true);
  const zone = await press(4, 'l', false, false);
  const first = await press(5, 'i', true, true);
  const second = await press(6, 'o', true, false);
  const close = await press(7, 'g', true, !keyboard);
  await wait('i', false);
  await wait('o', false);
  const exit = await press(8, 'g', false, keyboard);
  const tag = await press(9, 'b', true, keyboard);
  const end = await press(10, 'b', false, !keyboard);
  await until(async () => (await readTimeline())?.instances.length === before.length + 7,
    'all seven group intervals on disk');
  const saved = (await readTimeline()).instances;
  const fresh = saved.filter(item => !before.some(old => old.id === item.id));
  assert.deepEqual(saved.filter(item => !fresh.includes(item)), before);
  assert.equal(new Set(fresh.map(item => item.id)).size, 7);
  const get = name => fresh.find(c => c.actionName === name);
  for (const [name, from, to, lead] of [
    ['Entry', begin, entry, 0], ['Lane', begin, lane, .25], ['Zone', begin, zone, .5],
    ['First', first, close, 0], ['Second', second, close, 0], ['Exit', close, exit, 0],
    ['Decision', tag, end, 0],
  ]) {
    const clip = get(name);
    assert.ok(clip && clip.startTime < clip.endTime &&
      clip.startTime + lead >= from[0] && clip.startTime + lead <= from[1] &&
      clip.endTime >= to[0] && clip.endTime <= to[1], JSON.stringify({name, clip, from, to}));
    assert.deepEqual(clip.labels ?? [], name === 'Decision' ?
      [{group:'Place', name:'Inside'}, {group:'Side', name:'Left'}] : []);
  }
  assert.ok(Math.abs(get('Lane').startTime + .25 - get('Entry').startTime) < .001);
  assert.ok(Math.abs(get('Zone').startTime + .5 - get('Entry').startTime) < .001);
  for (const name of ['First', 'Second']) assert.equal(get(name).endTime, get('Exit').startTime);
  const total = saved.filter(c => c.actionName === 'Entry').length;
  await until(() => button('u').locator('output').evaluateAll((nodes, n) =>
    nodes.length === 1 && nodes[0].textContent === String(n), total), 'PUSH trigger self count');
  await controls.unchanged();
  console.log('PASS PUSH groups: two starts, two stops, two label groups, counter, seven saved intervals',
    capture ? 'Capture' : 'playhead ' + at);
  return fresh;
}


// Observe the trusted input in the same renderer that acknowledges the
// recording. Only booleans leave the listener, never keyboard input or DOM.
async function pressOpeningKey(button, page, key, session, due, acknowledge) {
  const probe = await button.evaluateHandle((node, expected) => {
    const events = [];
    const observe = event => {
      const state = {
        trusted: event.isTrusted, focused: document.hasFocus(),
        expected: event.key === expected && !event.repeat && !event.isComposing,
        idle: node.isConnected && node.dataset.codeWindowRecording !== 'true',
      };
      events.push({ state, event });
    };
    window.addEventListener('keydown', observe, true);
    return () => {
      window.removeEventListener('keydown', observe, true);
      return events.map(({ state, event }) => ({ ...state, handled: event.defaultPrevented }));
    };
  }, key);
  let events, clock;
  try {
    clock = await page.evaluate(async () => {
      const sample = await window.electronAPI.liveCapture.getCodingClock();
      if (!document.hasFocus()) throw Error('Capture panel lost focus before first input');
      return sample;
    });
    assert.ok(clock?.phase === 'recording' && clock.id === session.id &&
      clock.packagePath === session.packagePath && clock.elapsedSeconds >= due,
      'first press belongs to the same advancing Capture session');
    await page.keyboard.press(key);
    await acknowledge();
  } finally {
    events = await probe.evaluate(read => read()).catch(() => null);
    await probe.dispose().catch(() => {});
    console.log('Capture opening key:', JSON.stringify(events));
  }
  assert.deepEqual(events, [{ trusted: true, focused: true, expected: true, idle: true, handled: true }]);
  return clock.elapsedSeconds;
}

export async function pushSession({ controls, desktop, readTimeline, until, capture, seek, at }, captureStep = .35) {
  const { page, button, layout } = controls;
  const before = (await readTimeline()).instances;
  assert.deepEqual(layout.nativeDraft.links, []);
  assert.equal(layout.nativeDraft.archiveProfile.innerVersion, 100000);
  const session = capture ? await capture() : null;
  let last = session?.elapsedSeconds ?? 0;
  const wait = (id, on, acknowledge = false) => until(async () => {
    // Sample at the visible response, not after another trip through the
    // test driver and the hidden playback renderer. Require the same owner.
    const result = await button(id).evaluateAll(async (nodes, { on, clock }) => {
      if (nodes.length !== 1 || (nodes[0].dataset.codeWindowRecording === 'true') !== on) return false;
      return clock ? await window.electronAPI.liveCapture.getCodingClock() : true;
    }, { on, clock: acknowledge && !!session });
    if (result === false) return false;
    if (acknowledge && session) {
      assert.equal(result?.id, session.id);
      assert.equal(result?.packagePath, session.packagePath);
      assert.equal(result?.phase, 'recording');
      assert.ok(result.elapsedSeconds >= last);
      last = result.elapsedSeconds;
    }
    return true;
  }, 'group ' + id + ' ' + on);
  const press = async (step, id, on, keyboard, timedPointer = false) => {
    const position = at - 3 + step * .375;
    // On the first gesture the previous panel may still be giving focus
    // back to the player while the clock advances. Acquire the new panel
    // once, after this gap. Preserve timing between subsequent gestures.
    const entering = capture && keyboard && step === 0;
    if (!capture) await seek(position);
    if (keyboard && !entering) await focusShortcutWindow(desktop, page, until);
    // The possession test also verifies the actual trusted click target,
    // focus and active state at delivery. Prepare its coordinates during
    // the mandatory gap, not between the clock reading and the gesture.
    const point = capture && timedPointer ? await timedButtonPoint(button(id)) : null;
    let sent = position;
    if (capture) {
      await until(async () => {
        sent = (await capture()).elapsedSeconds;
        return sent >= last + captureStep;
      }, 'group Capture clock');
      if (captureStep > .6) assert.ok(sent - .5 > last + .1, 'disjoint command windows');
    }
    if (entering) {
      await focusShortcutWindow(desktop, page, until);
      sent = await pressOpeningKey(button(id), page, id, session, sent, () => wait(id, on, true));
    } else {
      if (keyboard) await page.keyboard.press(id);
      else if (point) await page.mouse.click(point.x, point.y);
      else await button(id).click();
      await wait(id, on, true);
    }
    const low = capture ? sent - .5 : position - .04;
    if (capture) assert.ok(last >= sent, 'acknowledgement follows gesture');
    return [low, capture ? last + .1 : position + .04];
  };
  return { page, button, before, wait, press };
}

export async function verifyNamedPush(options) {
  const { controls, readTimeline, until, capture, at } = options;
  const { button, before, wait, press } = await pushSession(options);
  const keyboard = !!capture || at > 4;
  const output = (key, value) => expect(button(key).locator('output')).toHaveText(value);
  await output('l', '0');
  await output('x', '0');
  const begin = await press(0, 'u', true, keyboard);
  await wait('k', true);
  await output('l', '1');
  const mark = await press(1, 'o', true, !keyboard);
  await output('x', '1');
  const marked = await press(2, 'o', false, keyboard);
  await output('x', '0');
  const exit = await press(3, 'u', false, !keyboard);
  await output('l', '1');
  const stop = await press(4, 'k', false, keyboard);
  await output('l', '0');
  const start = await press(5, 'i', true, keyboard);
  const close = await press(6, 'g', true, !keyboard);
  await wait('i', false);
  const end = await press(7, 'g', false, keyboard);
  const flag = await press(8, 'b', true, keyboard);
  const finish = await press(9, 'b', false, !keyboard);
  await until(async () => (await readTimeline())?.instances.length === before.length + 6,
    'six named STATE intervals on disk');
  const saved = (await readTimeline()).instances;
  const fresh = saved.filter(item => !before.some(old => old.id === item.id));
  assert.deepEqual(saved.filter(item => !fresh.includes(item)), before);
  assert.equal(new Set(fresh.map(item => item.id)).size, 6);
  const get = name => fresh.find(c => c.actionName === name);
  const phase = [{ group: 'Phase', name: 'In play' }];
  for (const [name, from, to, lead, labels] of [
    ['Open phase', begin, exit, 0, phase], ['Pursuit', begin, stop, .25, phase],
    ['Mark point', mark, marked, 0, phase], ['Previous', start, close, 0, []],
    ['Boundary line', close, end, 0, []], ['Flag', flag, finish, 0, [{ group: 'Place', name: 'Inside' }]],
  ]) {
    const clip = get(name);
    assert.ok(clip && clip.startTime < clip.endTime &&
      clip.startTime + lead >= from[0] && clip.startTime + lead <= from[1] &&
      clip.endTime >= to[0] && clip.endTime <= to[1], JSON.stringify({name, clip, from, to}));
    assert.deepEqual(clip.labels ?? [], labels);
  }
  assert.ok(Math.abs(get('Pursuit').startTime + .25 - get('Open phase').startTime) < .001);
  assert.equal(get('Previous').endTime, get('Boundary line').startTime);
  await controls.unchanged();
  console.log('PASS named PUSH, SHOW STATE, tracked labels and six intervals',
    capture ? 'Capture' : 'playhead ' + at);
  return fresh;
}

// Two Codes share entry and exit controls. The second DOWN for the first Code
// must keep its original interval. The label reads both receivers, not the keys.
export async function verifySharedPush(options) {
  const { controls, readTimeline, until, capture, at } = options;
  const { button, before, wait, press } = await pushSession(options);
  const keyboard = !!capture || at > 4;
  const meter = value => expect(button('x').locator('output')).toHaveText(value);
  await meter('0');
  const begin = await press(0, 'u', true, keyboard);
  await wait('k', true);
  await wait('l', true);
  await meter('1');
  // Both branches would apply. Neither receiver may stop and Finish may not start.
  await press(1, 'g', false, !keyboard);
  const exit = await press(2, 'u', false, !keyboard);
  await wait('k', true);
  await wait('l', true);
  const repeat = await press(3, 'i', true, !keyboard);
  const repeated = await press(4, 'i', false, keyboard);
  const mark = await press(5, 'o', true, keyboard);
  await expect(button('o').locator('output')).toHaveText('Begin / Finish');
  const marked = await press(6, 'o', false, !keyboard);
  await expect(button('o').locator('output')).toHaveCount(0);
  const stop = await press(7, 'g', true, !keyboard);
  await wait('k', false);
  await wait('l', false);
  await meter('0');
  const end = await press(8, 'g', false, keyboard);
  await until(async () => (await readTimeline())?.instances.length === before.length + 6,
    'six shared PUSH intervals on disk');
  const saved = (await readTimeline()).instances;
  const fresh = saved.filter(item => !before.some(old => old.id === item.id));
  assert.deepEqual(saved.filter(item => !fresh.includes(item)), before);
  assert.equal(new Set(fresh.map(item => item.id)).size, 6);
  const get = name => fresh.find(c => c.actionName === name);
  const tagged = [
    { group: 'Check', name: 'Together' },
    { group: 'Route', name: 'Begin / Finish' },
  ];
  for (const [name, from, to, lead, labels] of [
    ['Begin', begin, exit, 0, []], ['Lane alpha', begin, stop, .25, tagged],
    ['Lane beta', begin, stop, .5, tagged], ['Repeat', repeat, repeated, 0, []],
    ['Observe', mark, marked, 0, tagged], ['Finish', stop, end, 0, []],
  ]) {
    const clip = get(name);
    assert.ok(clip && clip.startTime < clip.endTime &&
      clip.startTime + lead >= from[0] && clip.startTime + lead <= from[1] &&
      clip.endTime >= to[0] && clip.endTime <= to[1], JSON.stringify({name, clip, from, to}));
    assert.deepEqual(clip.labels ?? [], labels);
    if (lead) {
      assert.ok(Math.abs(clip.startTime + lead - get('Begin').startTime) < .001);
      assert.equal(clip.endTime, get('Finish').startTime);
    }
  }
  await controls.unchanged();
  console.log('PASS shared PUSH: guarded stop, two starts, two ends, six rows, composed and tracked labels and intact source',
    capture ? 'Capture' : 'playhead ' + at);
  return fresh;
}

// Use the same package clock and actual floating window as the other
// button transitions. Read the resulting groups and values back from disk.
export async function verifyDocumentOutput(options) {
  const { controls, readTimeline, until, capture, at } = options;
  const { button, before, press } = await pushSession(options);
  const keyboard = !!capture || at > 4;
  await expect(button('v').locator('[data-code-window-title]')).toHaveText('East attack play check');
  await expect(button('q')).toHaveAttribute('title', /スクリプト/);
  const display = controls.page.locator('[data-code-window-button]').filter({
    has: controls.page.locator('[data-code-window-title]', { hasText: /^Info$/ }),
  });
  await expect(controls.page.locator("[data-code-window-button]").filter({
    has: controls.page.locator("[data-code-window-title]", { hasText: /^Relay$/ }),
  }).locator("output")).toHaveText("East attack play");
  await expect(controls.page.locator('output').filter({ hasText: 'Identity/token/' }))
    .toHaveText('Identity/token/East attack play');
  await expect(display.locator('output')).toHaveText('East/channel');
  await expect(display).toHaveCSS('background-color', 'rgb(0, 0, 255)');
  const track = await press(0, 'u', true, keyboard);
  await expect(display.locator('output')).toHaveText('East attack play/East attack');
  await expect(display).toHaveCSS('background-color', 'rgb(255, 0, 0)');
  await press(1, 'v', false, !keyboard);
  await press(2, 'q', false, true);
  const tracked = await press(3, 'u', false, !keyboard);
  await expect(display.locator('output')).toHaveText('East/channel');
  await expect(display).toHaveCSS('background-color', 'rgb(0, 0, 255)');
  const mark = await press(4, 'o', true, !keyboard);
  const marked = await press(5, 'o', false, keyboard);
  await until(async () => (await readTimeline())?.instances.length === before.length + 2,
    'document output intervals on disk');
  const saved = (await readTimeline()).instances;
  const fresh = saved.filter(item => !before.some(old => old.id === item.id));
  assert.deepEqual(saved.filter(item => !fresh.includes(item)), before);
  assert.equal(new Set(fresh.map(item => item.id)).size, 2);
  for (const [row, from, to, group, name] of [
    ['Track', track, tracked, 'channel', 'East attack play check'],
    ['Mark', mark, marked, 'Phase', 'East attack play'],
  ]) {
    const clip = fresh.find(item => item.actionName === row);
    assert.ok(clip && clip.startTime < clip.endTime &&
      clip.startTime >= from[0] && clip.startTime <= from[1] &&
      clip.endTime >= to[0] && clip.endTime <= to[1], JSON.stringify({row, clip, from, to}));
    assert.deepEqual(clip.labels, [{group, name}]);
  }
  await controls.unchanged();
  console.log('PASS document outputs: CODE, CODE ID, BUTTON, manual and automatic labels',
    capture ? 'Capture' : 'playhead ' + at);
  return fresh;
}

// Only the two saved IF programs describe the transition. Read back the
// persisted intervals to catch a stale state, retimed start, or a dropped UP.
export async function verifyHandoff(options) {
  const { controls, capture, at, readTimeline, until } = options;
  const { button, before, wait, press } = await pushSession(options);
  const keyboard = !!capture || at > 4;
  const meter = value => expect(button('x').locator('output')).toHaveText(value);
  const stop = async (start, step, key, viaKey) => {
    // The capture sample remains valid for up to 500 ms. Require
    // disjoint time windows even on a slow or throttled renderer.
    if (capture) await until(async () =>
      (await capture()).elapsedSeconds > start[1] + .5, 'advance handoff clock');
    const end = await press(step, key, false, viaKey);
    assert.ok(end[0] > start[1], JSON.stringify({start, end}));
    return end;
  };
  await meter('0');
  await wait('k', false);
  await wait('l', false);
  const begin = await press(0, 'u', true, keyboard);
  await wait('l', true);
  const started = await stop(begin, 1, 'u', !keyboard);
  await press(2, 'v', false, keyboard);
  const change = await press(3, 'g', true, !keyboard);
  await wait('l', false);
  await wait('k', true);
  await meter('1');
  const changed = await stop(change, 4, 'g', keyboard);
  await press(5, 'v', false, !keyboard);
  const end = await press(6, 'i', true, keyboard);
  await wait('k', false);
  await meter('0');
  const closed = await stop(end, 7, 'i', !keyboard);
  await until(async () => (await readTimeline())?.instances.length === before.length + 5,
    'phase transition persisted');
  const saved = (await readTimeline()).instances;
  const ids = new Set(before.map(item => item.id));
  assert.deepEqual(saved.filter(item => ids.has(item.id)), before);
  const fresh = saved.filter(item => !ids.has(item.id));
  assert.equal(new Set(fresh.map(item => item.id)).size, 5);
  const row = name => fresh.find(item => item.actionName === name);
  for (const [name, from, to, lead, label] of [
    ['First marker', begin, started, 0],
    ['First phase', begin, change, .5, 'Opening'],
    ['Change', change, changed, 0],
    ['Second phase', change, end, .25, 'Closing'],
    ['Final marker', end, closed, 0],
  ]) {
    const item = row(name);
    assert.ok(item && item.startTime < item.endTime &&
      item.startTime + lead >= from[0] && item.startTime + lead <= from[1] &&
      item.endTime >= to[0] && item.endTime <= to[1], JSON.stringify({name,item,from,to}));
    assert.deepEqual(item.labels ?? [], label ? [{group:'Period', name:label}] : []);
  }
  assert.equal(row('First phase').endTime, row('Change').startTime);
  assert.ok(Math.abs(row('Second phase').startTime + .25 - row('Change').startTime) < .001);
  assert.equal(row('Second phase').endTime, row('Final marker').startTime);
  await controls.unchanged();
  console.log('PASS saved UP/DOWN handoff: one boundary, two leads, five intervals and both labels',
    capture ? 'Capture' : 'playhead ' + at);
  return fresh;
}
