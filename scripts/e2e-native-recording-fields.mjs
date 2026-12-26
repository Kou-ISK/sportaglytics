import { suites } from './e2e-state-scenarios.mjs';
import { review } from './e2e-observe-report.mjs';
import { expect } from 'playwright/test';
import { verifyWindowSettings, verifyButtonGuards } from './e2e-native-window-settings.mjs';
import { verifyDormantLag, verifyInheritedLead } from './e2e-dormant-lag.mjs';
import { verifyWriterChoice } from './e2e-native-writer-choice.mjs';
import { verifyZoneLabels } from './e2e-native-zone-labels.mjs';
import { verifyPeriodLabels } from './e2e-native-period-labels.mjs';
import { verifyWriterPalette } from './e2e-native-writer-palette.mjs';
import { verifyWriterExit } from './e2e-native-writer-exit.mjs';
import { verifyWriterState } from './e2e-native-writer-state.mjs';
import { verifyPossession } from './e2e-native-possession.mjs';
import { verifyStats } from './e2e-native-recording-stats.mjs';
import { verifyLinkedLabels } from './e2e-linked-labels.mjs';
import { verifyPushFork } from './e2e-native-push-fork.mjs';
import { verifyGuardedFlow } from './e2e-guarded-flow.mjs';
import { verifyPushClock } from './e2e-native-push-clock.mjs';
import { verifyHandoff, verifyDocumentOutput, verifySharedPush, verifyNamedPush, verifyNativePush, verifyPushGroup } from './e2e-native-push.mjs';
import { verifyActivationLabel } from './e2e-activation-label.mjs';
import { resumeCodeWindow } from './e2e-resume-code-window.mjs';
import { verifyNativeBatchNames } from './e2e-native-batch-names.mjs';
import { verifyActiveCodeActions } from './e2e-active-code-actions.mjs';
import { verifyConditionalTiming, verifyDiagnosticFocus } from './e2e-native-conditional-timing.mjs';
import { checkPublicWindows, showStoredEdges, verifyInertLabelFans } from './e2e-native-link-diagnostics.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { join } from 'node:path';
import { workingDocument } from './e2e-native-working-path.mjs';
import { clickTimedButton as clickTimedLabel, focusShortcutWindow } from './e2e-code-window-package-focus.mjs';

export async function verifyNativeRecordingFields({
  desktop,
  root,
  openFile,
  timeline,
  main,
  record,
  readTimeline,
  until,
}) {
  const video = main.locator('#video_0_html5_api');
  const seek = async (time) => {
    assert.equal(await video.evaluate((v) => v.paused), true);
    await timeline.evaluate(
      (time) =>
        window.electronAPI.timelineWindow.sendCommand({ type: 'seek', time }),
      time,
    );
    await until(
      async () =>
        video.evaluate(
          (v, t) => !v.seeking && Math.abs(v.currentTime - t) < 0.03,
          time,
        ),
      'paused recording frame ' + time,
    );
  };
  await checkPublicWindows(desktop, openFile);
  if (process.argv.includes('--state-text')) {
    const controls = await openArchivedFields({ desktop, root, openFile, name: 'label-fans' });
    await verifyInertLabelFans({ controls, readTimeline, desktop, until, focus: focusShortcutWindow, seek });
    const options = { desktop, root, openFile, name: 'archive-profile', copyName: 'Archive copy.stcw' };
    const profiled = await openArchivedFields(options);
    const profile = profiled.layout.nativeDraft.archiveProfile;
    assert.deepEqual(profile.issues, []);
    assert.equal(profile.envelope, 'nested-keyed-100000');
    assert.equal(profile.payload, 'zlib');
    assert.equal(profile.outerVersion, 100000);
    assert.equal(profile.innerVersion, 100000);
    assert.deepEqual(profile.shapes.find(s => s.role === 'edge').classes, ['SyntheticLink', 'NSObject']);
    assert.equal(profile.shapes.find(s => s.role === 'edge').refs.length, 9);
    await profiled.saveCopy(until);
    await profiled.unchanged();
    const reopened = await openArchivedFields({ ...options, reopenCopy: true });
    await verifyInertLabelFans({ controls: reopened, readTimeline, desktop, until, focus: focusShortcutWindow, seek });
    console.log('PASS archive metadata: keyed wrapper and edge classes, compressed source, Save As, inert reopen');
  }
  const fields = await openArchivedFields({
    desktop, root, openFile, name: 'script-fields',
  });
  await seek(1);
  await record(
    fields.page,
    fields.button('c'),
    fields.button('C'),
    'Away input Lineout',
    ['Set Piece', 'Away input Throw'],
  );
  await record(fields.page, 'c', 'Shift+C', 'Away input Lineout', [
    'Set Piece',
    'Away input Throw',
  ]);
  await fields.unchanged();

  let batch;
  if (process.argv.includes('--state-text')) {
    await seek(6);
    batch = await verifyNativeBatchNames({ desktop, root, openFile, record, readTimeline, until });
  }
  const clip = await verifyReactiveInterval({
    desktop, root, openFile, timeline, readTimeline, until, seek,
    recordedVideo: video,
    isPaused: () => video.evaluate((v) => v.paused),
    at: 4,
  });
  console.log(
    'Native fields: script-supplied name and group, pointer + assigned key, single extended interval passed',
  );
  return { reactiveClip: clip, batch };
}

export async function openArchivedFields({ desktop, root, openFile, name, fixture = name, reopenCopy = false, copyName = 'State copy.stcw' }) {
  // Exercise both archive representations through the same operations.
  // The original filename and working-copy path must not select behavior.
  if (process.argv.includes('--versioned-controls') &&
      ['push-group', 'push-pair', 'writer-branches', 'Play', 'Stats'].includes(fixture)) {
    fixture = 'versioned-' + fixture;
  }
  if (process.argv.includes('--empty-controls')) {
    if (fixture === 'push-switch') fixture = 'empty-push';
    if (fixture === 'flagged-title') fixture = 'empty-palette';
  }
  const source = join(root, name + '.CWcode2SC');
  const bytes = Buffer.from(
    await fs.readFile(
      new URL(
        '../electron/src/sportscodeWindow/' + fixture + '.synthetic.b64',
        import.meta.url,
      ),
      'utf8',
    ),
    'base64',
  );
  try {
    await fs.writeFile(source, bytes, { flag: 'wx' });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    // Reopening the same original must never reset it to the fixture.
    assert.deepEqual(await fs.readFile(source), bytes);
  }
  const working = await workingDocument(desktop, source);
  const copy = join(root, copyName);
  const page = reopenCopy ? await openFile(copy, copy) : await openFile(source, working);
  const { layout } = JSON.parse(await fs.readFile(working, 'utf8'));
  if (fixture.startsWith('versioned-')) {
    assert.equal(layout.nativeDraft.archiveProfile.documentVersion,
      fixture === 'versioned-push-pair' ? '2.0' : '1.0.1');
    assert.ok(layout.buttons.every(b => b.nativeOrigin.scriptRegularExpression === false));
    console.log('PASS archived version and flags', fixture, reopenCopy ? 'copy' : 'original');
  }
  if (fixture === 'empty-push' || fixture === 'empty-palette') {
    const blanks = layout.buttons.filter(b => b.scriptSource === '');
    assert.equal(blanks.length, fixture === 'empty-push' ? 3 : 5);
    console.log('PASS preserved empty fields', fixture, blanks.length);
  }
  const fields = (layout) => layout.buttons.map(({ id, name, color, scriptIdentifier, scriptSource, nativeOrigin }) =>
    ({ id, name, color, scriptIdentifier, scriptSource, nativeOrigin }));
  if (reopenCopy) {
    const saved = JSON.parse(await fs.readFile(copy, 'utf8'));
    assert.deepEqual(fields(saved.layout), fields(layout));
    assert.deepEqual(saved.layout.nativeDraft, layout.nativeDraft);
  }
  const button = (keys) => {
    const entry = layout.buttons.find(
      (b) => b.nativeOrigin?.shortcut?.keys === keys,
    );
    assert.equal(entry.type, 'native');
    assert.equal(entry.hotkey, undefined);
    return page.locator('[data-code-window-button="' + entry.id + '"]');
  };
  const manual = layout.buttons.find(b => b.scriptIdentifier === 'manual');
  return {
    checkCount: async (until, items) => {
      const { id } = layout.buttons.find(b => b.scriptIdentifier === 'rowCount');
      const count = items.filter(item => item.actionName === 'Away input Lineout').length;
      await until(() => page.locator('[data-code-window-button="' + id + '"] output')
        .evaluateAll((nodes, n) => nodes.length === 1 && nodes[0].textContent === String(n), count),
      'confirmed instances on the current recording timeline');
      await until(() => button('c').locator('output').evaluateAll((nodes, n) =>
        nodes.length === 1 && nodes[0].textContent === String(n), count),
      'self counter stays a recording STATE source');
      console.log('PASS timed STATE source and self count', count);
      const tagged = layout.buttons.find(b => b.scriptIdentifier === 'tagCount');
      const expected = items.filter(item => item.actionName === 'Away input Lineout' &&
        ['SHOT', 'Loose'].every(name => item.labels?.some(label => label.name === name))).length;
      await until(() => page.locator('[data-code-window-button="' + tagged.id + '"] output')
        .evaluateAll((nodes, n) => nodes.length === 1 && nodes[0].textContent === String(n), expected),
      'filtered instances match both saved labels');
      const staged = layout.buttons.find(b => b.scriptIdentifier === 'groupCount');
      // SHOT is in Set Piece, not Stage. The Stage label on this scene is Jump.
      const grouped = items.filter(item => item.actionName === 'Away input Lineout' &&
        item.labels?.some(label => label.group === 'Stage' && label.name === 'Jump') &&
        item.labels.some(label => label.group === 'Set Piece' && label.name === 'SHOT')).length;
      assert.ok(grouped > 0);
      await until(() => page.locator('[data-code-window-button="' + staged.id + '"] output')
        .evaluateAll((nodes, n) => nodes.length === 1 && nodes[0].textContent === String(n), grouped),
      'the label and the required group are on separate tags of one completed instance');
      console.log('PASS native GROUP across distinct tags', grouped);
      const fixed = items.filter(c => c.actionName === 'Fixed Pitch.').length;
      const manual = items.filter(c => c.actionName === 'Phase Same color title.').length;
      assert.ok(fixed > 0 && manual > 0);
      const rate = layout.buttons.find(b => b.scriptIdentifier === 'rate');
      const percent = 100 * manual / fixed;
      const fill = percent >= 80 ? 'rgb(0, 153, 0)' : percent < 60 ? 'rgb(204, 0, 0)' :
        percent < 79 ? 'rgb(255, 204, 0)' : 'rgba(0, 0, 0, 0)';
      await until(() => page.locator('[data-code-window-button="' + rate.id + '"]')
        .evaluate((node, { fill, value }) => getComputedStyle(node).backgroundColor === fill &&
          node.querySelector('output')?.textContent === value &&
          !node.dataset.codeWindowRecording, {fill, value: Math.round(percent) + '%'}),
      'confirmed manual/timed ratio uses archived palette and disk rows');
      console.log('PASS committed Code ratio', manual, 'of', fixed);
      console.log('PASS native COUNT AND', expected, 'of', count);
    },
    layout,
    manualFrame: manual && [manual.x, manual.y, manual.width, manual.height].map(Math.round),
    page,
    button,
    pairedPointer: () => {
      const entry = layout.buttons.find(b => b.scriptIdentifier === 'pairedPointer');
      assert.equal(entry.nativeOrigin.shortcut, undefined);
      assert.equal(entry.hotkey, undefined);
      return page.locator('[data-code-window-button="' + entry.id + '"]');
    },
    saveCopy: async (until) => {
      await desktop.evaluate(({ dialog }, filePath) => {
        dialog.showSaveDialog = async () => ({ canceled: false, filePath });
      }, copy);
      await page.getByRole('button', { name: '編集', exact: true }).click();
      await page.getByRole('button', { name: '別名保存' }).click();
      await until(() => fs.access(copy).then(() => true, () => false), 'state script Save As');
      const saved = JSON.parse(await fs.readFile(copy, 'utf8'));
      // A projection is never an authored title, a changed script or a new key.
      assert.deepEqual(fields(saved.layout), fields(layout));
      assert.deepEqual(saved.layout.nativeDraft, layout.nativeDraft);
    },
    unchanged: async () => assert.deepEqual(await fs.readFile(source), bytes),
  };
}

export async function checkStateOpacity({ page, layout, clockLock }, until, active) {
  // Capture keeps advancing while Playwright checks the UI. Require all
  // colors, titles, opacity and pending keys on the SAME rendered frame.
  const wanted = [
    ['C', active ? 'SHOT' : '', active ? 'rgb(255, 0, 0)' : 'rgb(0, 0, 255)', active ? '1' : '0.15'],
    ['b', active ? 'One, active' : 'Other, state', active ? 'rgb(0, 204, 102)' : 'rgb(102, 51, 0)'],
    ['h', active ? 'From Away input Lineout!' : '', active ? 'rgb(0, 204, 102)' : 'rgb(51, 51, 51)'],
    ...['u', 'y'].map(k => [k, active ? 'Via Away input Lineout' : '', active ? 'rgb(255, 102, 0)' : 'rgb(51, 51, 51)']),
    ['g', 'Pass', undefined, active ? '1' : '0.4'],
    ...(active ? [['v', 'Loose'], ['d', 'Loose head'], ['n']] : []),
  ].map(([key, title, fill, opacity]) => {
    const matches = layout.buttons.filter(b => b.nativeOrigin?.shortcut?.keys === key);
    assert.equal(matches.length, 1, key);
    assert.equal(matches[0].type, 'native');
    assert.equal(matches[0].hotkey, undefined);
    return { id: matches[0].id, title, fill, opacity, invalid: key === 'n' };
  });
  await until(() => page.evaluate(({ wanted, active, clockLock }) => {
    if (clockLock !== undefined && (!clockLock.isConnected ||
        !(clockLock instanceof HTMLButtonElement) || !clockLock.disabled ||
        clockLock.getAttribute('aria-pressed') !== 'true')) return false;
    const buttons = [...document.querySelectorAll('[data-code-window-button]')];
    if (active) {
      const waiting = [...document.querySelectorAll('details')].filter(el =>
        el.textContent.includes('記録条件待ちのキー割当'));
      if (waiting.length !== 1 || waiting[0].querySelectorAll('li').length !== 4 ||
          !['O', 'P', 'Shift+D', 'Shift+K'].every(k => waiting[0].textContent.includes('（' + k + '）')))
        return false;
    }
    return wanted.every(({id, title, fill, opacity, invalid}) => {
      const matches = buttons.filter(el => el.dataset.codeWindowButton === id);
      if (matches.length !== 1) return false;
      const el = matches[0];
      if (invalid) return /未対応の命令.*anchor/.test(el.getAttribute('title'));
      const style = getComputedStyle(el);
      return el.querySelector('[data-code-window-title]')?.textContent === title &&
        (!fill || style.backgroundColor === fill) && (!opacity || style.opacity === opacity);
    });
  }, { wanted, active, clockLock }), 'native label titles, palettes, opacity, pending shortcuts and Capture lock ' + active);
}

// The same archived chord labels two different rows from independent
// STATE sources. A duplicate saved name must never count as a stopped Code.
async function useStateReference(controls, desktop, until, expected, pointer, focusedBurst = false) {
  const { page, button } = controls;
  const label = button('Z');
  await until(() => label.evaluateAll((matches, title) => {
    const [node] = matches;
    return matches.length === 1 &&
    node.querySelector('[data-code-window-title]')?.textContent === title &&
    getComputedStyle(node).opacity === (title === 'Carry' ? '1' : '0.65') &&
    getComputedStyle(node).backgroundColor ===
      (title === 'Jump' ? 'rgb(0, 204, 102)' : 'rgb(102, 51, 0)') &&
    node.querySelector('[data-code-window-shortcut="source"]')?.innerText === 'Shift+Z';
  }, expected), 'saved-name and ID state, title, color and shortcut ' + expected);
  if (expected === 'Carry') {
    const blocked = button('q');
    assert.match(await blocked.getAttribute('title'), /参照先のボタン名が重複/);
    await blocked.click();
    await focusShortcutWindow(desktop, page, until);
    await page.keyboard.press('q');
  } else if (!pointer && !focusedBurst) {
    await focusShortcutWindow(desktop, page, until);
  }
  if (pointer) await label.click();
  else await page.keyboard.press('Shift+Z');
}

// The capture fixture has 1.5 s of real time. Don't spend two animation
// frames per click waiting for the static buttons to settle. Hit-test each
// target immediately before a real pointer event, including after scrolling.
export async function applyStateLabels(controls, desktop, until, pointer = false, afterJump) {
  const { button, page } = controls;
  const click = locator => pointer ? clickTimedLabel(page, locator) : locator.click();
  await checkStateOpacity(controls, until, true);
  if (pointer) {
    await click(button('n'));
    await click(button('d'));
  } else {
    // Leave the pointer target fixed across delivery of the preceding
    // warning. A locator click alone would follow a jumping canvas.
    await button('n').scrollIntoViewIfNeeded();
    const target = button('d');
    const center = () => target.evaluate(node => {
      const box = node.getBoundingClientRect();
      return [box.left + box.width / 2, box.top + box.height / 2];
    });
    const point = await center();
    await button('n').click();
    const warning = page.getByRole('alert').filter({ hasText: /未対応の命令.*anchor/ });
    await expect(warning).toBeVisible();
    assert.deepEqual(await center(), point, 'warning must not displace the next label');
    assert.ok(await target.evaluate((node, [x,y]) => node.contains(document.elementFromPoint(x,y)), point));
    await page.mouse.click(...point);
    await expect(warning).toHaveCount(0);
    assert.deepEqual(await center(), point, 'clearing the warning keeps the canvas still');
  }
  if (pointer) await click(button('b'));
  else await focusShortcutWindow(desktop, page, until);
  await page.keyboard.press('n');
  if (!pointer) await page.keyboard.press('b');
  await page.keyboard.press('v');
  if (pointer) await page.keyboard.press('g');
  else await button('g').click();
  await page.keyboard.press('h');
  const pairedPointer = controls.pairedPointer();
  if (pointer) await clickTimedLabel(page, pairedPointer, 'From Away input Lineout!');
  else {
    assert.equal(await pairedPointer.locator('[data-code-window-title]').textContent(), 'From Away input Lineout!');
    await pairedPointer.click();
  }
  // Reverse which of the two controls is clicked on the capture clock.
  // Both groups must survive and remain in the same order.
  await useStateReference(controls, desktop, until, 'Jump', !pointer, pointer);
  if (afterJump) await afterJump();
  if (!pointer) await focusShortcutWindow(desktop, page, until);
  if (pointer) await click(button('u'));
  else await page.keyboard.press('u');
  if (pointer) await page.keyboard.press('y');
  else await button('y').click();
}

// Use package time in both modes. A source video's currentTime restarts at
// each live segment and cannot be used to compare captured intervals.
// Exercise the actual document, recording owner and on-disk timeline together.
// The paused and live clocks must be distinguishable even on a rewound frame.
export async function verifyStateCode({ controls, desktop, until, readTimeline, seek, at, capture }) {
  const { page, button, manualFrame } = controls;
  const trigger = button('w');
  const target = button('m');
  const row = 'Phase Same color title.';
  const before = (await readTimeline()).instances;
  const check = (active, visible) => until(() => target.evaluate((node, {active, visible, row}) =>
    (node.dataset.codeWindowRecording === 'true') === active &&
    node.querySelector('[data-code-window-title]')?.textContent === (visible ? row : '') &&
    getComputedStyle(node).backgroundColor === (visible ? 'rgb(102, 51, 0)' : 'rgb(51, 51, 51)'),
  { active, visible, row }), 'conditional Code recording, row name and palette ' + [active, visible]);
  const key = async () => {
    await focusShortcutWindow(desktop, page, until);
    await page.keyboard.press('m');
  };
  await check(false, false);
  assert.equal(await target.locator('[data-code-window-shortcut="source"]').innerText(), 'M');
  await target.scrollIntoViewIfNeeded();
  assert.deepEqual(await target.evaluate(node => {
    const { left, top, width, height } = node.getBoundingClientRect();
    if (!node.contains(document.elementFromPoint(left + width/2, top + height/2))) return null;
    return [node.offsetLeft, node.offsetTop, node.offsetWidth, node.offsetHeight];
  }), manualFrame);
  await target.click();
  await key();
  await check(false, false);
  let last;
  const act = async (time, operation) => {
    if (!capture) {
      await seek(at + time);
      await operation();
      return [at + time - 0.04, at + time + 0.04];
    }
    if (last !== undefined)
      await until(async () => (await capture()).elapsedSeconds > last + 0.55, 'Capture clock advancing');
    const low = (await capture()).elapsedSeconds;
    await operation();
    last = (await capture()).elapsedSeconds;
    return [low - 0.5, last + 0.1];
  };
  const checkTrigger = (active) => until(() => trigger.evaluate((node, on) =>
    (node.dataset.codeWindowRecording === 'true') === on &&
    getComputedStyle(node).backgroundColor === (on ? 'rgb(0, 204, 102)' : 'rgb(51, 51, 51)'),
  active), 'self highlight restores original fill ' + active);
  const triggerKey = async () => {
    await focusShortcutWindow(desktop, page, until);
    await page.keyboard.press('w');
  };
  await checkTrigger(false);
  const start = await act(-3, capture ? triggerKey : () => trigger.click());
  await checkTrigger(true);
  await check(false, true);
  await useStateReference(controls, desktop, until, 'Carry', Boolean(capture));
  const opened = await act(-2.5, capture ? () => target.click() : key);
  await check(true, true);
  const stop = await act(-2, capture ? () => trigger.click() : triggerKey);
  await checkTrigger(false);
  await until(async () => (await readTimeline())?.instances.length === before.length + 1,
    'only trigger saved, manual Code still active');
  await check(true, true);
  // The manual Code is still running but neither referenced Code is on.
  await useStateReference(controls, desktop, until, '', !capture);
  // The owner keeps the original resolved row after the trigger ends.
  // Enter attaches text to the running Code, not to the last closed trigger.
  await page.getByRole('button', { name: '記録中のメモ', exact: true }).click();
  const editor = page.getByRole('dialog', { name: '記録中のメモ' });
  const memo = editor.getByRole('textbox', { name: '場面のメモ' });
  await memo.fill('Review sequence');
  await memo.press('Enter');
  await editor.waitFor({ state: 'detached' });
  await check(true, true);
  const closed = await act(-1, capture ? key : () => target.click());
  await check(false, false);
  await until(async () => (await readTimeline())?.instances.length === before.length + 2,
    'one manual Code and one source saved');
  const after = (await readTimeline()).instances;
  const fresh = after.filter(item => !before.some(old => old.id === item.id));
  assert.deepEqual(after.filter(item => !fresh.includes(item)), before);
  assert.equal(fresh.length, 2);
  for (const [name, [lo, hi], [endLo, endHi]] of [['Away input', start, stop], [row, opened, closed]]) {
    const clip = fresh.find(item => item.actionName === name);
    assert.ok(clip && clip.startTime >= lo && clip.startTime <= hi && clip.endTime >= endLo &&
      clip.endTime <= endHi && clip.startTime < clip.endTime, JSON.stringify({ name, lo, hi, endLo, endHi, clip }));
    assert.equal(clip.memo ?? '', name === row ? 'Review sequence' : '');
    assert.deepEqual(clip.labels ?? [], name === row ? [] : [{ group: 'Entry', name: 'Carry' }]);
  }
  await controls.unchanged();
  console.log('PASS native complementary STATE labels, color and opacity', capture ? 'Capture' : 'playhead');
  console.log('PASS native self highlight + label + memo', capture ? 'Capture' : 'playhead');
  console.log('PASS manual STATE Code', capture ? 'Capture' : 'playhead', fresh.map(c => [c.startTime, c.endTime]));
  return fresh;
}

export async function verifyReactiveInterval({
  desktop, root, openFile, timeline, readTimeline, until, seek, isPaused, at, reopenCopy = false, recordedVideo,
}) {
  const ungrouped = process.argv.includes('--ungrouped-labels');
  const titles = process.argv.includes('--resolved-titles');
  const state = process.argv.includes('--state-text');
  assert.ok([ungrouped, titles, state].filter(Boolean).length <= 1, 'Run each native archive separately');
  const fixture = state ? 'comparison-state' : titles ? 'resolved-titles' : ungrouped ? 'ungrouped-reactive' : 'linked-reactive';
  console.log('START native recording', fixture, 'package time', at);
  const input = titles ? '${Team1}' : 'Away input';
  if (state) {
    if (suites.references) {
      const controls = await openArchivedFields({
        desktop, root, openFile, name: 'push-pair', reopenCopy, copyName: 'Pair copy.stcw',
      });
      await verifyNativePush({ controls, desktop, readTimeline, until, seek, at });
      if (!reopenCopy) await controls.saveCopy(until);
      await controls.unchanged();
      const group = await openArchivedFields({
        desktop, root, openFile, name: 'push-group', reopenCopy, copyName: 'Group copy.stcw',
      });
      await verifyPushGroup({ controls: group, desktop, readTimeline, until, seek, at });
      if (!reopenCopy) await group.saveCopy(until);
      await group.unchanged();
      const named = await openArchivedFields({
        desktop, root, openFile, name: 'push-name', reopenCopy, copyName: 'Named copy.stcw',
      });
      await verifyNamedPush({ controls: named, desktop, readTimeline, until, seek, at });
      if (!reopenCopy) await named.saveCopy(until);
      await named.unchanged();
      const shared = await openArchivedFields({
        desktop, root, openFile, name: 'push-switch', reopenCopy, copyName: 'Shared controls.stcw',
      });
      await verifySharedPush({ controls: shared, desktop, readTimeline, until, seek, at });
      if (!reopenCopy) await shared.saveCopy(until);
      await shared.unchanged();
    }
    if (suites.writers) {
      const events = await openArchivedFields({
        desktop, root, openFile, name: 'push-timing', reopenCopy, copyName: 'Timed events.stcw',
      });
      await verifyPossession({ controls: events, desktop, readTimeline, until, seek, at });
      if (!reopenCopy) await events.saveCopy(until);
      await events.unchanged();
      const writers = await openArchivedFields({
        desktop, root, openFile, name: 'writer-state', reopenCopy, copyName: 'State chain.stcw',
      });
      await verifyWriterState({ controls: writers, desktop, readTimeline, until, seek, at });
      if (!reopenCopy) await writers.saveCopy(until);
      await writers.unchanged();
      const guarded = await openArchivedFields({
        desktop, root, openFile, name: 'writer-exit', reopenCopy, copyName: 'Entry guards.stcw',
      });
      await verifyWriterExit({ controls: guarded, desktop, readTimeline, until, seek, at });
      if (!reopenCopy) await guarded.saveCopy(until);
      await guarded.unchanged();
      const choice = await openArchivedFields({
        desktop, root, openFile, name: 'writer-branches', reopenCopy, copyName: 'Choices.stcw',
      });
      await verifyWriterChoice({ controls: choice, desktop, readTimeline, until, seek, at });
      if (!reopenCopy) await choice.saveCopy(until);
      await choice.unchanged();
      const periods = await openArchivedFields({
        desktop, root, openFile, name: 'period-labels', reopenCopy, copyName: 'Periods.stcw',
      });
      await verifyPeriodLabels({ controls: periods, desktop, readTimeline, until, seek, at });
      if (!reopenCopy) await periods.saveCopy(until);
      await periods.unchanged();
      const zones = await openArchivedFields({
        desktop, root, openFile, name:'zone-labels', reopenCopy, copyName:'Zones.stcw',
      });
      await verifyZoneLabels({controls:zones, desktop, readTimeline, until, seek, at});
      if (!reopenCopy) await zones.saveCopy(until);
      await zones.unchanged();
    }
    if (suites.settings) {
      for (const [name, copyName] of [['writer-palette', 'Palette states.stcw'], ['writer-data', 'Stored data.stcw'], ['flagged-title', 'Image names.stcw']]) {
        const tinted = await openArchivedFields({ desktop, root, openFile, name, reopenCopy, copyName });
        await verifyWriterPalette({ controls: tinted, desktop, readTimeline, until, seek, at });
        if (!reopenCopy) await tinted.saveCopy(until);
        await tinted.unchanged();
      }
      const manualLag = await openArchivedFields({
        desktop, root, openFile, name: 'dormant-lag', reopenCopy, copyName: 'Manual controls.stcw',
      });
      await verifyDormantLag({ controls: manualLag, desktop, readTimeline, until, seek, at });
      if (!reopenCopy) await manualLag.saveCopy(until);
      await manualLag.unchanged();
      const inherited = await openArchivedFields({
        desktop, root, openFile, name: 'window-lead', reopenCopy, copyName: 'Window lead controls.stcw',
      });
      await verifyInheritedLead({ controls: inherited, desktop, readTimeline, until, seek, at });
      if (!reopenCopy) await inherited.saveCopy(until);
      await inherited.unchanged();
      for (const join of [true, false]) {
        const controls = await openArchivedFields({
          desktop, root, openFile, name: join ? 'join-row' : 'separate-row',
          reopenCopy: !join && reopenCopy, copyName: 'Separate intervals.stcw',
        });
        await verifyWindowSettings({ controls, desktop, readTimeline, until, seek, at }, join);
        if (!join && !reopenCopy) await controls.saveCopy(until);
        await controls.unchanged();
      }
      const guardedCodes = await openArchivedFields({
        desktop,
        root,
        openFile,
        name: 'button-guards',
        reopenCopy,
        copyName: 'Guards.stcw',
      });
      await verifyButtonGuards({
        controls: guardedCodes,
        desktop,
        readTimeline,
        until,
        seek,
        at,
      });
      if (!reopenCopy) await guardedCodes.saveCopy(until);
      await guardedCodes.unchanged();
      if (recordedVideo) for (const fromCopy of [false, true]) {
        const outputs = await openArchivedFields({
          desktop, root, openFile, name: 'movie-observations', reopenCopy: fromCopy, copyName: 'Movie observations copy.stcw',
        });
        const before = (await readTimeline()).instances;
        const matches = before.filter(item => item.actionName === 'Guard Passage' &&
          item.labels?.some(label => label.name === 'Outside'));
        assert.ok(matches.length);
        const page = outputs.page;
        const region = name => page.getByRole('region', { name, exact: true });
        const total = before.filter(item => item.actionName === 'Guard Passage').length;
        const displays = [['Total', total], ['Tagged', matches.length], ['Second total', total]];
        await page.getByRole('button', { name: 'コード', exact: true }).click();
        for (const [name, count] of displays) {
          const entry = outputs.layout.buttons.find(button => button.name === name);
          assert.equal(entry.type, 'native');
          const surface = page.locator('[data-code-window-button="' + entry.id + '"]');
          await expect(surface.locator('output')).toHaveText(String(count));
          await surface.click();
          await expect(surface).not.toHaveAttribute('data-code-window-recording', 'true');
        }
        await page.getByRole('button', { name: 'Report', exact: true }).click();
        for (const [name, count] of displays) {
          await expect(region(name).locator('output')).toHaveText('行「Guard Passage」 · ' + count + '件');
          await expect(region(name).getByRole('button')).toHaveCount(0);
        }
        console.log('PASS three count-only surfaces, Code and Report', fromCopy ? 'copy' : 'archive');
        const choices = region('Review choices');
        await expect(choices).toContainText('行「Guard Passage」 · ' + matches.length + '件');
        await expect(choices).toContainText('純正ボタンの操作は無効');
        await expect(region('Review both')).toContainText('行「Guard Passage」 · 0件');
        await expect(region('No match')).toHaveCount(0);
        await review(await desktop.firstWindow(), choices.getByRole('button', {name:'場面を再生'}),
          matches.length, [matches[0].startTime, matches[0].endTime]);
        const selected = before.filter(item => item.actionName !== 'Advance' &&
          item.labels?.some(label => label.group === 'Zone') &&
          item.labels.some(label => label.name === 'Outside') &&
          !item.labels.some(label => label.name === 'Inside' || label.name === 'Void'));
        assert.ok(selected.length);
        const filtered = region('Other');
        await expect(filtered).toContainText('行「Advance」を除く · ' + selected.length + '件');
        await expect(filtered).toContainText('ラベル「Outside」 から除外 「Inside」「Void」');
        await expect(filtered).toContainText('同じ場面にグループ「Zone」あり');
        await expect(filtered).toContainText('純正ボタンの操作は無効');
        await review(await desktop.firstWindow(), filtered.getByRole('button', {name:'場面を再生'}),
          selected.length, [selected[0].startTime, selected[0].endTime]);
        console.log('PASS grouped AND NOT, excluded row and matching playback', fromCopy ? 'copy' : 'archive');
        assert.deepEqual((await readTimeline()).instances, before);
        if (!fromCopy) await outputs.saveCopy(until);
        await outputs.unchanged();
        console.log('PASS read-only movie results, real scene playback and no authored actions', fromCopy ? 'copy' : 'archive');
      }
      const boundary = await openArchivedFields({
        desktop, root, openFile, name: 'push-handoff', reopenCopy, copyName: 'Boundary controls.stcw',
      });
      await verifyHandoff({ controls: boundary, desktop, readTimeline, until, seek, at });
      if (!reopenCopy) await boundary.saveCopy(until);
      await boundary.unchanged();
    }
    if (suites.references) {
      const writer = await openArchivedFields({
        desktop, root, openFile, name: 'Play', reopenCopy, copyName: 'Play copy.stcw',
      });
      await verifyLinkedLabels({desktop,root,until,controls:writer,readTimeline,seek,at,isPaused},openArchivedFields);
      if (!reopenCopy) await writer.saveCopy(until);
      await writer.unchanged();
      await verifyStats(openArchivedFields, { desktop, root, openFile, readTimeline, until, seek, at, reopenCopy });
      const outputs = await openArchivedFields({
        desktop, root, openFile, name: 'document-output', reopenCopy, copyName: 'Output copy.stcw',
      });
      await verifyDocumentOutput({ controls: outputs, desktop, readTimeline, until, seek, at });
      if (!reopenCopy) await outputs.saveCopy(until);
      await outputs.unchanged();
      const flow = await openArchivedFields({
        desktop, root, openFile, name: 'guarded-flow', reopenCopy, copyName: 'Guarded flow.stcw',
      });
      await verifyGuardedFlow({ controls: flow, desktop, readTimeline, until, seek, at });
      if (!reopenCopy) await flow.saveCopy(until);
      await flow.unchanged();
      const fork = await openArchivedFields({
        desktop, root, openFile, name: 'push-fork', reopenCopy, copyName: 'Branches.stcw',
      });
      await verifyPushFork({ controls: fork, desktop, readTimeline, until, seek, timeline, at, isPaused });
      if (!reopenCopy) await fork.saveCopy(until);
      await fork.unchanged();
      const delayed = await openArchivedFields({
        desktop, root, openFile, name: 'push-clock', reopenCopy, copyName: 'Clock copy.stcw',
      });
      await verifyPushClock({ controls: delayed, desktop, readTimeline, until, seek, timeline, at, isPaused, recordedVideo });
      if (!reopenCopy) await delayed.saveCopy(until);
      await delayed.unchanged();
    }
  }
  let reactive = await openArchivedFields({
    desktop, root, openFile, name: fixture, reopenCopy: state && reopenCopy,
  });
  const assertClosed = async () => {
    await until(async () =>
      (await reactive.button('C').locator('[data-code-window-title]').textContent()) === '',
      'no stale title after recording closes');
    assert.equal(await reactive.button('b').locator('[data-code-window-title]').textContent(), 'Other, state');
    await checkStateOpacity(reactive, until, false);
    const waiting = reactive.page.locator('details').filter({ hasText: '記録条件待ちのキー割当' });
    const issues = reactive.page.locator('details').filter({ hasText: '使用できないキー割当' });
    assert.equal(await waiting.locator('li').count(), 12);
    assert.match(await waiting.textContent(), /native-ref-\d+（Shift\+C）/);
    assert.ok((await waiting.textContent()).includes('（Shift+D）'));
    assert.ok((await waiting.textContent()).includes('（Shift+K）'));
    assert.match(await issues.textContent(), /純正リンク/);
    assert.doesNotMatch(await issues.textContent(), /Shift\+C|記録中の参照コード/);
    assert.match(await reactive.button('C').getAttribute('title'), /条件待ち/);
    await focusShortcutWindow(desktop, reactive.page, until);
    await reactive.button('C').click();
    await reactive.page.keyboard.press('Shift+C');
    await reactive.button('h').click();
    await reactive.page.keyboard.press('h');
    await reactive.page.keyboard.press('u');
    await reactive.button('y').click();
    // STATE = 0 is true, but there is no live target. Do not relabel a prior clip.
    await reactive.page.keyboard.press('b');
    await reactive.button('d').click();
  };
  if (state) {
    await assertClosed();
    const resumed = await resumeCodeWindow({
      desktop, timeline, controls: reactive, readTimeline, until, seek, isPaused, at,
      reopen: openFile => openArchivedFields({ desktop, root, openFile, name: fixture, reopenCopy }),
    });
    reactive = resumed.controls;
    await verifyActivationLabel({ controls: reactive, desktop, until, readTimeline, seek, at });
    await verifyActiveCodeActions({ controls: reactive, desktop, until, readTimeline, seek, at });
    await verifyConditionalTiming({ controls: reactive, desktop, until, readTimeline, seek, isPaused, at });
    await verifyStateCode({ controls: reactive, desktop, until, readTimeline, seek, at });
  }
  const assertConditionalBlocked = async () => {
    const conditional = reactive.button('d');
    assert.equal(await conditional.locator('[data-code-window-title]').textContent(), '');
    assert.equal(await conditional.locator('[data-code-window-shortcut="source"]').innerText(), 'D');
    assert.match(await conditional.getAttribute('title'), /スクリプト 2行目：未対応の命令/);
  };
  if (titles) {
    await assertConditionalBlocked();
    const title = (key) => reactive.button(key).locator('[data-code-window-title]');
    const badge = (key) => reactive.button(key).locator('[data-code-window-shortcut="source"]');
    assert.equal(await title('c').innerText(), input + ' Lineout');
    assert.equal(await title('C').innerText(), input + ' Throw');
    assert.equal(await title('b').count(), 0);
    assert.equal(await badge('c').count(), 0);
    assert.equal(await badge('C').innerText(), 'Shift+C');
    assert.equal(await badge('b').innerText(), 'B');
  }
  const before = (await readTimeline()).instances;
  const evidence = await showStoredEdges(reactive.page, 1);
  const detail = await evidence.rows.first().innerText();
  assert.match(detail, /ID native-ref-3、停止前にラベルを適用 オン/);
  assert.match(detail, /ID native-ref-4、停止前にラベルを適用 オフ/);
  await evidence.close();
  if (state && at === 4) await verifyDiagnosticFocus(reactive.page, desktop, until, isPaused);
  const blocked = reactive.button('j');
  assert.match(await blocked.getAttribute('title'), /純正リンク/);
  await seek(at - 2);
  await blocked.click();
  await seek(at - 1);
  await focusShortcutWindow(desktop, reactive.page, until);
  await reactive.page.keyboard.press('j');
  await seek(at);
  await focusShortcutWindow(desktop, reactive.page, until);
  await reactive.button('c').click();
  if (state) await applyStateLabels(reactive, desktop, until);
  if (titles) {
    await focusShortcutWindow(desktop, reactive.page, until);
    // Exercise the negative control while the referenced row is active.
    // The group is unique, so no valid label can overwrite a false positive.
    await reactive.button('d').click();
    await focusShortcutWindow(desktop, reactive.page, until);
    await reactive.page.keyboard.press('d');
    await assertConditionalBlocked();
    await reactive.page.keyboard.press('b');
  }
  if (ungrouped) {
    await reactive.button('d').click();
    await focusShortcutWindow(desktop, reactive.page, until);
    await reactive.page.keyboard.press('d'); // same value, no duplicate
  }
  await seek(at + 1);
  await focusShortcutWindow(desktop, reactive.page, until);
  const repeatOwner = titles ? timeline : reactive.page;
  if (titles) await focusShortcutWindow(desktop, timeline, until);
  await repeatOwner.keyboard.press('c');
  // Two seconds after activation the fixed interval would already have ended. The label must be
  // inside the single extended interval and the original start must survive.
  await seek(at + 2);
  await focusShortcutWindow(desktop, reactive.page, until);
  if (titles || state) await reactive.button('C').click();
  await reactive.page.keyboard.press('Shift+C');
  if (ungrouped) {
    await reactive.page.keyboard.press('v');
    await reactive.button(' ').waitFor(); // saved Space loses to workspace playback
    assert.equal(await isPaused(), true);
  }
  await focusShortcutWindow(desktop, timeline, until);
  await timeline.keyboard.press('Space');
  await until(
    async () => (await readTimeline())?.instances.length === before.length + 1,
    'reactivated interval saved',
  );
  await timeline.keyboard.press('Space');
  await until(
    isPaused,
    'pause after reactivation',
  );
  if (state) {
    await assertClosed();
    await reactive.checkCount(until, (await readTimeline()).instances);
    if (!reopenCopy) await reactive.saveCopy(until);
  }
  const after = (await readTimeline()).instances;
  const fresh = after.filter((c) => !before.some((old) => old.id === c.id));
  assert.equal(fresh.length, 1);
  const [clip] = fresh;
  assert.equal(clip.actionName, input + ' Lineout');
  assert.ok(Math.abs(clip.startTime - (at - 1.25)) < 0.04, String(clip.startTime));
  assert.ok(Math.abs(clip.endTime - (at + 2.5)) < 0.04, String(clip.endTime));
  assert.deepEqual(clip.labels, state ? [
    { group: 'FROM', name: 'Loose head' },
    { group: 'Phase', name: 'One, active' },
    { group: 'Play', name: 'Pass' },
    { group: 'Result', name: 'From Away input Lineout!' },
    { group: 'Pointer', name: 'From Away input Lineout!' },
    { group: 'Stage', name: 'Jump' },
    { group: 'Area', name: 'Via Away input Lineout' },
    { group: 'Side', name: 'Via Away input Lineout' },
    { group: 'Set Piece', name: 'SHOT' },
    { group: '', name: 'Loose' },
  ] : [
    ...(titles ? [{ group: '${Team2} Source', name: input }] : []),
    { group: titles ? 'Team2 Phase' : 'Set Piece', name: input + ' Throw' },
    ...(ungrouped ? [
      { group: '', name: 'Away input Throw' },
      { group: '', name: 'Loose' },
    ] : []),
  ]);
  assert.deepEqual(
    after.filter((c) => c.id !== clip.id),
    before,
  );
  if (titles) await assertConditionalBlocked();
  await reactive.unchanged();
  console.log('PASS native recording', fixture, clip.startTime, clip.endTime, clip.labels.length, 'labels');
  return clip;
}
