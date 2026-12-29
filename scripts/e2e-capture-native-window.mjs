import { bindCapturePanel, closeCapturePanel } from "./e2e-capture-focus.mjs";
import { suites } from './e2e-state-scenarios.mjs';
import { verifyWindowSettings, verifyButtonGuards } from './e2e-native-window-settings.mjs';
import { verifyDormantLag, verifyInheritedLead } from './e2e-dormant-lag.mjs';
import { clockLinks } from './e2e-link-editing.mjs';
import { observeCapturePush } from './e2e-capture-push-receipt.mjs';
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
import { verifyActiveCodeActions } from './e2e-active-code-actions.mjs';
import { verifyConditionalTiming } from './e2e-native-conditional-timing.mjs';
import assert from 'node:assert/strict';
import { expect } from 'playwright/test';
import fs from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';
import { applyStateLabels, checkStateOpacity, openArchivedFields, verifyStateCode, verifyReactiveInterval } from './e2e-native-recording-fields.mjs';

async function until(check, description) {
  const end = Date.now() + 15000;
  do {
    if (await check()) return;
    await delay(60);
  } while (Date.now() < end);
  throw new Error('Timed out: ' + description);
}

// This check runs after the existing continuous-playback measurement. No
// changes to its playback window, waiting classification or generated input.
export async function verifyCaptureNativeWindow({
  desktop, main, timeline, root, pkg, previous,
}) {
  const readCollection = async () => {
    try {
      return JSON.parse(await fs.readFile(join(pkg, 'timeline.json'), 'utf8'));
    } catch (error) {
      if (error instanceof SyntaxError) return null;
      throw error;
    }
  };
  const readTimeline = async () => {
    const saved = await readCollection();
    if (saved?.version !== 3) return saved;
    assert.equal(saved.active,'メイン');
    return saved.timelines.find(entry => entry.name === saved.active).document;
  };
  const initial = await main.evaluate(() => window.electronAPI.liveCapture.getState());
  const capture = () => main.evaluate(() => window.electronAPI.liveCapture.getCodingClock());
  const stateText = process.argv.includes('--state-text');
  const exerciseClock = process.argv.includes('--capture-clock');
  const clockButton = (page) => page.getByRole('button', { name: 'Capture（収録時刻で記録）' });
  if (previous) {
    assert.equal(initial, null);
    if (exerciseClock) {
      const saved = (await readTimeline()).instances;
      assert.deepEqual(saved.find((c) => c.id === previous.realtime.id), previous.realtime);
      if (stateText) {
        assert.deepEqual(saved.find(c => c.id === previous.resumed.id), previous.resumed);
        if (previous.expired) {
          assert.deepEqual(saved.find(c => c.id === previous.expired.id), previous.expired);
          console.log('PASS cold expired-input control: no late labels');
        }
        if (suites.settings) {
          assert.equal(previous.linkRows.length, 6);
          for (const row of previous.linkRows) assert.deepEqual(saved.find(c => c.id === row.id), row);
          console.log("PASS cold STCW v9 linked intervals, automatic notes, labels and IDs");
        }
        assert.equal(previous.pushed.length, 5);
        for (const item of previous.pushed)
          assert.deepEqual(saved.find(c => c.id === item.id), item);
        console.log('PASS cold native PUSH: IDs, times and labels');
        if (suites.references) {
          assert.equal(previous.group.length, 7);
          for (const item of previous.group)
            assert.deepEqual(saved.find(c => c.id === item.id), item);
          console.log('PASS cold PUSH groups: IDs, times and labels');
          assert.equal(previous.named.length, 6);
          for (const item of previous.named)
            assert.deepEqual(saved.find(c => c.id === item.id), item);
          console.log('PASS cold named PUSH: IDs, times and labels');
          assert.deepEqual(saved.find(c => c.id === previous.missed.id), previous.missed);
          console.log('PASS cold label percentage: unlabelled Capture interval retained');
        }
        if (suites.settings) {
          assert.equal(previous.guardRows.length, 3);
          for (const item of previous.guardRows)
            assert.deepEqual(
              saved.find((c) => c.id === item.id),
              item,
            );
          console.log('PASS cold button guards: IDs, times and accepted labels');
          assert.equal(previous.settingsRows.length, 3);
          for (const item of previous.settingsRows)
            assert.deepEqual(saved.find(c => c.id === item.id), item);
          console.log('PASS cold native window settings: merged and separate rows with IDs, times and labels');
          assert.equal(previous.manualRows.length, 5);
          for (const item of previous.manualRows)
            assert.deepEqual(saved.find(c => c.id === item.id), item);
          console.log('PASS cold manual Lag intervals: IDs, times and labels');
          assert.equal(previous.boundaryRows.length, 5);
          for (const item of previous.boundaryRows)
            assert.deepEqual(saved.find(c => c.id === item.id), item);
          console.log('PASS cold UP/DOWN handoff: five IDs, times and labels');
        }
        assert.equal(previous.reviewRows.length, 6);
        for (const item of previous.reviewRows)
          assert.deepEqual(saved.find(c => c.id === item.id), item);
        if (suites.writers) {
          assert.equal(previous.zoneRows.length, 4);
          for (const item of previous.zoneRows)
            assert.deepEqual(saved.find(c => c.id === item.id), item);
          console.log('PASS cold zone rows: Capture IDs, times, groups and labels');
          assert.equal(previous.periodRows.length, 6);
          for (const item of previous.periodRows)
            assert.deepEqual(saved.find(c => c.id === item.id), item);
          console.log('PASS cold period rows: Capture IDs, times and labels');
        }
        if (suites.settings) {
          assert.equal(previous.paletteRows.length, 12);
          assert.equal(new Set(previous.paletteRows.map(row => row.id)).size, 12);
          for (const item of previous.paletteRows)
            assert.deepEqual(saved.find(c => c.id === item.id), item);
          console.log('PASS cold writer palette: Capture IDs, times and labels');
        }
        if (suites.writers) {
          assert.equal(previous.exitRows.length, 6);
          for (const item of previous.exitRows)
            assert.deepEqual(saved.find(c => c.id === item.id), item);
          console.log('PASS cold writer EXIT: Capture IDs, times and labels');
          assert.equal(previous.choiceRows.length, 6);
          for (const item of previous.choiceRows)
            assert.deepEqual(saved.find(c => c.id === item.id), item);
          console.log('PASS cold writer choices: Capture IDs, times and labels');
          assert.equal(previous.writerRows.length, 6);
          for (const item of previous.writerRows)
            assert.deepEqual(saved.find(c => c.id === item.id), item);
          console.log('PASS cold writer states: Capture IDs, times and labels');
          assert.equal(previous.possessionRows.length, 4);
          for (const item of previous.possessionRows)
            assert.deepEqual(saved.find(c => c.id === item.id), item);
          console.log('PASS cold possession: Capture IDs, times and labels');
        }
        assert.equal(previous.sharedRows.length, 6);
        for (const item of previous.sharedRows)
          assert.deepEqual(saved.find(c => c.id === item.id), item);
        console.log('PASS cold shared PUSH: IDs, times and labels');
        if (suites.references) {
          assert.deepEqual(saved.find(c => c.id === previous.linkedRow.id), previous.linkedRow);
          console.log('PASS cold linked windows: ID, time and eight labels');
          assert.equal(previous.outputRows.length, 2);
          for (const item of previous.outputRows)
            assert.deepEqual(saved.find(c => c.id === item.id), item);
          console.log('PASS cold document outputs: IDs, times, manual and automatic labels');
          assert.equal(previous.flowRows.length, 8);
          for (const item of previous.flowRows)
            assert.deepEqual(saved.find(c => c.id === item.id), item);
          console.log('PASS cold guarded flow and timed labels: eight IDs, times and labels');
          assert.equal(previous.forkRows.length, 8);
          for (const item of previous.forkRows)
            assert.deepEqual(saved.find(c => c.id === item.id), item);
          console.log('PASS cold branching PUSH: eight IDs, times and labels');
          assert.equal(previous.clockRows.length, 6);
          for (const item of previous.clockRows)
            assert.deepEqual(saved.find(c => c.id === item.id), item);
          console.log('PASS cold delayed PUSH: IDs and times');
        }
        assert.equal(previous.tracked.length, 6);
        for (const item of previous.tracked)
          assert.deepEqual(saved.find(c => c.id === item.id), item);
        console.log('PASS cold tracked labels: IDs, times and groups');
        assert.equal(previous.batch.length, 3);
        for (const item of previous.batch)
          assert.deepEqual(saved.find(c => c.id === item.id), item);
        assert.equal(previous.timed.length, 3);
        for (const item of previous.timed)
          assert.deepEqual(saved.find(c => c.id === item.id), item);
        assert.equal(previous.stateCode.length, 2);
        for (const item of previous.stateCode)
          assert.deepEqual(saved.find(c => c.id === item.id), item);
        assert.equal(previous.stateCode.filter(c=>c.memo === 'Review sequence').length, 1);
        console.log('PASS cold Capture notes: IDs, notes, labels and times');
      }
      if (stateText) {
        assert.deepEqual((await readCollection()).timelines[1], previous.hidden);
        console.log('PASS cold hidden Capture: rows, timestamps, IDs, labels');
      }
      previous = previous.review;
    }
    await timeline.getByTestId('timeline-instance-' + previous.id).waitFor();
    assert.deepEqual(
      (await readTimeline()).instances.find((item) => item.id === previous.id),
      previous,
      'exact captured instance survives cold opening',
    );
  } else {
    assert.equal(initial?.phase, 'recording');
  }

  await timeline.evaluate(() => {
    globalThis.nativeClock = null;
    // request-sync returns a snapshot even when the paused clock isn't ticking.
    const update = ({ currentTime, isPlaying }) => {
      globalThis.nativeClock = { currentTime, isPlaying };
    };
    window.electronAPI.timelineWindow.onSync(update);
    window.electronAPI.timelineWindow.onClock(update);
    window.electronAPI.timelineWindow.sendCommand({ type: 'request-sync' });
  });
  const paused = () => timeline.evaluate(() => globalThis.nativeClock?.isPlaying === false);
  await until(() => timeline.evaluate(() => Boolean(globalThis.nativeClock)), 'package clock');
  await bindCapturePanel(desktop, main);
  await bindCapturePanel(desktop, timeline);
  if (!(await paused())) {
    await focusShortcutWindow(desktop, timeline, until);
    await timeline.keyboard.press('Space');
    await until(paused, 'paused before tagging');
  }

  const openFile = async (source) => {
    const panel = desktop.windows().find((page) => page.url().includes('#/coding-panel'));
    if (panel) await closeCapturePanel(desktop, panel, until);
    await focusShortcutWindow(desktop, main, until);
    await desktop.evaluate(({ dialog }, filePath) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] });
      // Opening a native document must never prompt for a converted file.
      dialog.showSaveDialog = async () => ({ canceled: true });
    }, source);
    const opened = desktop.waitForEvent('window', { timeout: 15000 });
    await desktop.evaluate(({ Menu }) => {
      const item = Menu.getApplicationMenu()?.getMenuItemById('open-code-window-file');
      if (!item?.enabled) throw new Error('Code Window file menu unavailable');
      item.click();
    });
    const page = await opened;
    await page.getByRole('button', { name: 'コード', exact: true }).click();
    // Each file opens a new panel. Bind only after the actual Code UI
    // has loaded. Never reuse the previously closed panel's reference.
    await bindCapturePanel(desktop, page);
    if (previous) assert.equal(await clockButton(page).count(), 0);
    return page;
  };
  if (previous && exerciseClock && stateText && suites.references) {
    // Check the saved ratio before the next exercise adds another hit.
    const before = (await readTimeline()).instances;
    const flags = before.filter(row => row.actionName === 'Flag');
    assert.equal(flags.length, 3);
    assert.equal(flags.filter(row => row.labels?.some(label => label.name === 'Inside')).length, 2);
    const stats = await openArchivedFields({
      desktop, root, openFile, name: 'Stats', copyName: 'Stats copy.stcw', reopenCopy: true,
    });
    await expect(stats.button('w').locator('output')).toHaveText('67%');
    assert.deepEqual((await readTimeline()).instances, before);
    await stats.unchanged();
    console.log('PASS cold label percentage before new recording: 2/3 = 67%');
  }
  const seekReview = async (time) => {
    assert.ok(await paused());
    await timeline.evaluate((time) =>
      window.electronAPI.timelineWindow.sendCommand({ type: 'seek', time }), time);
    await timeline.waitForFunction((time) =>
      globalThis.nativeClock?.isPlaying === false &&
      Math.abs(globalThis.nativeClock.currentTime - time) < 0.02, time);
  };
  const clip = await verifyReactiveInterval({
    desktop, root, openFile, timeline, readTimeline, until,
    reopenCopy: Boolean(previous),
    at: previous ? 16 : 10,
    isPaused: paused,
    seek: seekReview,
  });
  if (previous) {
    assert.notEqual(previous.id, clip.id);
    assert.equal(clip.actionName, previous.actionName);
    assert.deepEqual(clip.labels, previous.labels, 'same file on delayed and completed clocks');
    assert.equal(await capture(), null);
  } else {
    await until(async () => {
      const state = await capture();
      assert.equal(state?.phase, 'recording');
      assert.equal(state.id, initial.id);
      return state.inputs[0].segmentCount > initial.inputs[0].segmentCount;
    }, 'capture kept growing while tagging');
  }
  if (!previous && exerciseClock) {
    console.log('START native Capture clock on a paused review frame');
    const tick = await capture();
    assert.equal(tick.id, initial.id);
    assert.equal(tick.packagePath, initial.packagePath);
    assert.equal(tick.phase, 'recording');
    assert.equal(tick.inputs.length, initial.inputs.length);
    assert.ok(tick.elapsedSeconds >= initial.elapsedSeconds);
    assert.ok(!('mediaAngles' in tick));
    const fullBytes = Buffer.byteLength(JSON.stringify(initial));
    const clockBytes = Buffer.byteLength(JSON.stringify(tick));
    assert.ok(clockBytes < fullBytes);
    console.log('Capture IPC snapshot and clock bytes', fullBytes, clockBytes);
    const guardRows = [];
    const settingsRows = [];
    let linkRows, missed, pushed, group, named, reviewRows, sharedRows, possessionRows, writerRows, exitRows, choiceRows, paletteRows, periodRows, zoneRows, manualRows, boundaryRows, linkedRow, outputRows, flowRows, forkRows, clockRows;
    if (stateText) {
      if (suites.settings) {
        linkRows = await clockLinks({ desktop, root, openFile, readTimeline, until, seekReview, clockButton, capture, timeline });
      }
      // Review on an earlier paused frame while the same feed keeps growing.
      // Re-open these same bytes later with the Capture clock selected.
      const review = await openArchivedFields({ desktop, root, openFile, name: 'push-switch' });
      await expect(clockButton(review.page)).toHaveAttribute('aria-pressed', 'false');
      reviewRows = await verifySharedPush({ controls: review, desktop, readTimeline, until, seek: seekReview, at: 4 });
      assert.equal((await capture()).id, initial.id);
      assert.ok((await capture()).elapsedSeconds > 4);
      const pair = await openArchivedFields({ desktop, root, openFile, name: 'push-pair' });
      const clock = clockButton(pair.page);
      await expect(clock).toHaveAttribute('aria-pressed', 'false');
      await clock.click();
      await expect(clock).toHaveAttribute('aria-pressed', 'true');
      const frozen = await timeline.evaluate(() => globalThis.nativeClock.currentTime);
      pushed = await verifyNativePush({ controls: pair, desktop, readTimeline, until, capture });
      assert.equal(await timeline.evaluate(() => globalThis.nativeClock.currentTime), frozen);
      await clock.click();
      await expect(clock).toHaveAttribute('aria-pressed', 'false');
      if (suites.references) {
        const batchControls = await openArchivedFields({ desktop, root, openFile, name: 'push-group' });
        const groupClock = clockButton(batchControls.page);
        await expect(groupClock).toHaveAttribute('aria-pressed', 'false');
        await groupClock.click();
        await expect(groupClock).toHaveAttribute('aria-pressed', 'true');
        group = await verifyPushGroup({ controls: batchControls, desktop, readTimeline, until, capture });
        assert.equal(await timeline.evaluate(() => globalThis.nativeClock.currentTime), frozen);
        await groupClock.click();
        await expect(groupClock).toHaveAttribute('aria-pressed', 'false');
        const names = await openArchivedFields({ desktop, root, openFile, name: 'push-name' });
        const namedClock = clockButton(names.page);
        await expect(namedClock).toHaveAttribute('aria-pressed', 'false');
        await namedClock.click();
        await expect(namedClock).toHaveAttribute('aria-pressed', 'true');
        named = await verifyNamedPush({ controls: names, desktop, readTimeline, until, capture });
        assert.equal(await timeline.evaluate(() => globalThis.nativeClock.currentTime), frozen);
        await namedClock.click();
        await expect(namedClock).toHaveAttribute('aria-pressed', 'false');
      }
      const shared = await openArchivedFields({ desktop, root, openFile, name: 'push-switch' });
      const sharedClock = clockButton(shared.page);
      await expect(sharedClock).toHaveAttribute('aria-pressed', 'false');
      await sharedClock.click();
      await expect(sharedClock).toHaveAttribute('aria-pressed', 'true');
      sharedRows = await verifySharedPush({ controls: shared, desktop, readTimeline, until, capture });
      for (const clip of reviewRows) {
        const live = sharedRows.find(c => c.actionName === clip.actionName);
        assert.notEqual(live.id, clip.id);
        assert.ok(live.startTime > 4);
        assert.deepEqual(live.labels, clip.labels);
      }
      assert.equal(await timeline.evaluate(() => globalThis.nativeClock.currentTime), frozen);
      await sharedClock.click();
      await expect(sharedClock).toHaveAttribute('aria-pressed', 'false');
      if (suites.writers) {
        const events = await openArchivedFields({ desktop, root, openFile, name: 'push-timing' });
        const eventClock = clockButton(events.page);
        await expect(eventClock).toHaveAttribute('aria-pressed', 'false');
        await eventClock.click();
        await expect(eventClock).toHaveAttribute('aria-pressed', 'true');
        possessionRows = await verifyPossession({ controls: events, desktop, readTimeline, until, capture });
        assert.equal(await timeline.evaluate(() => globalThis.nativeClock.currentTime), frozen);
        await eventClock.click();
        await expect(eventClock).toHaveAttribute('aria-pressed', 'false');
        const writers = await openArchivedFields({ desktop, root, openFile, name: 'writer-state' });
        const writerStateClock = clockButton(writers.page);
        await expect(writerStateClock).toHaveAttribute('aria-pressed', 'false');
        await writerStateClock.click();
        await expect(writerStateClock).toHaveAttribute('aria-pressed', 'true');
        writerRows = await verifyWriterState({ controls: writers, desktop, readTimeline, until, capture });
        assert.equal(await timeline.evaluate(() => globalThis.nativeClock.currentTime), frozen);
        await writerStateClock.click();
        await expect(writerStateClock).toHaveAttribute('aria-pressed', 'false');
        const guarded = await openArchivedFields({ desktop, root, openFile, name: 'writer-exit' });
        const guardedClock = clockButton(guarded.page);
        await expect(guardedClock).toHaveAttribute('aria-pressed', 'false');
        await guardedClock.click();
        await expect(guardedClock).toHaveAttribute('aria-pressed', 'true');
        exitRows = await verifyWriterExit({ controls: guarded, desktop, readTimeline, until, capture });
        assert.equal(await timeline.evaluate(() => globalThis.nativeClock.currentTime), frozen);
        await guardedClock.click();
        await expect(guardedClock).toHaveAttribute('aria-pressed', 'false');
        const choice = await openArchivedFields({ desktop, root, openFile, name: 'writer-branches' });
        const choiceClock = clockButton(choice.page);
        await expect(choiceClock).toHaveAttribute('aria-pressed', 'false');
        await choiceClock.click();
        await expect(choiceClock).toHaveAttribute('aria-pressed', 'true');
        choiceRows = await verifyWriterChoice({ controls: choice, desktop, readTimeline, until, capture });
        assert.equal(await timeline.evaluate(() => globalThis.nativeClock.currentTime), frozen);
        await choiceClock.click();
        await expect(choiceClock).toHaveAttribute('aria-pressed', 'false');
        const periods = await openArchivedFields({ desktop, root, openFile, name: 'period-labels' });
        const periodClock = clockButton(periods.page);
        await expect(periodClock).toHaveAttribute('aria-pressed', 'false');
        await periodClock.click();
        await expect(periodClock).toHaveAttribute('aria-pressed', 'true');
        periodRows = await verifyPeriodLabels({ controls: periods, desktop, readTimeline, until, capture });
        assert.equal(await timeline.evaluate(() => globalThis.nativeClock.currentTime), frozen);
        await periodClock.click();
        await expect(periodClock).toHaveAttribute('aria-pressed', 'false');
        const zones = await openArchivedFields({desktop, root, openFile, name:'zone-labels'});
        const zoneClock = clockButton(zones.page);
        await expect(zoneClock).toHaveAttribute('aria-pressed', 'false');
        await zoneClock.click();
        await expect(zoneClock).toHaveAttribute('aria-pressed', 'true');
        zoneRows = await verifyZoneLabels({controls:zones, desktop, readTimeline, until, capture});
        assert.equal(await timeline.evaluate(() => globalThis.nativeClock.currentTime), frozen);
        await zoneClock.click();
        await expect(zoneClock).toHaveAttribute('aria-pressed','false');
      }
      if (suites.settings) {
        paletteRows = [];
        for (const name of ['writer-palette', 'writer-data', 'flagged-title']) {
          const tinted = await openArchivedFields({ desktop, root, openFile, name });
          const tintedClock = clockButton(tinted.page);
          await expect(tintedClock).toHaveAttribute('aria-pressed', 'false');
          await tintedClock.click();
          await expect(tintedClock).toHaveAttribute('aria-pressed', 'true');
          paletteRows.push(...await verifyWriterPalette({ controls: tinted, desktop, readTimeline, until, capture }));
          assert.equal(await timeline.evaluate(() => globalThis.nativeClock.currentTime), frozen);
          await tintedClock.click();
          await expect(tintedClock).toHaveAttribute('aria-pressed', 'false');
        }
        const manualLag = await openArchivedFields({ desktop, root, openFile, name: 'dormant-lag' });
        const manualClock = clockButton(manualLag.page);
        await expect(manualClock).toHaveAttribute('aria-pressed', 'false');
        await manualClock.click();
        await expect(manualClock).toHaveAttribute('aria-pressed', 'true');
        manualRows = await verifyDormantLag({ controls: manualLag, desktop, readTimeline, until, capture });
        assert.equal(await timeline.evaluate(() => globalThis.nativeClock.currentTime), frozen);
        await manualClock.click();
        await expect(manualClock).toHaveAttribute('aria-pressed', 'false');
        const inherited = await openArchivedFields({ desktop, root, openFile, name: 'window-lead' });
        const inheritedClock = clockButton(inherited.page);
        await expect(inheritedClock).toHaveAttribute('aria-pressed', 'false');
        await inheritedClock.click();
        await expect(inheritedClock).toHaveAttribute('aria-pressed', 'true');
        manualRows.push(...await verifyInheritedLead({ controls: inherited, desktop, readTimeline, until, capture }));
        assert.equal(await timeline.evaluate(() => globalThis.nativeClock.currentTime), frozen);
        await inheritedClock.click();
        await expect(inheritedClock).toHaveAttribute('aria-pressed', 'false');
        for (const join of [true, false]) {
          const controls = await openArchivedFields({
            desktop, root, openFile, name: join ? 'join-row' : 'separate-row',
          });
          const clock = clockButton(controls.page);
          await expect(clock).toHaveAttribute('aria-pressed', 'false');
          await clock.click();
          await expect(clock).toHaveAttribute('aria-pressed', 'true');
          settingsRows.push(...await verifyWindowSettings({ controls, desktop, readTimeline, until, capture }, join));
          assert.equal(await timeline.evaluate(() => globalThis.nativeClock.currentTime), frozen);
          await clock.click();
          await expect(clock).toHaveAttribute('aria-pressed', 'false');
        }
        const guardedCodes = await openArchivedFields({
          desktop,
          root,
          openFile,
          name: 'button-guards',
        });
        const buttonPolicyClock = clockButton(guardedCodes.page);
        await buttonPolicyClock.click();
        await expect(buttonPolicyClock).toHaveAttribute('aria-pressed', 'true');
        guardRows.push(
          ...(await verifyButtonGuards({
            controls: guardedCodes,
            desktop,
            readTimeline,
            until,
            capture,
          })),
        );
        assert.equal(
          await timeline.evaluate(() => globalThis.nativeClock.currentTime),
          frozen,
        );
        await buttonPolicyClock.click();
        await expect(buttonPolicyClock).toHaveAttribute('aria-pressed', 'false');
        const boundary = await openArchivedFields({ desktop, root, openFile, name: 'push-handoff' });
        const boundaryClock = clockButton(boundary.page);
        await expect(boundaryClock).toHaveAttribute('aria-pressed', 'false');
        await boundaryClock.click();
        await expect(boundaryClock).toHaveAttribute('aria-pressed', 'true');
        boundaryRows = await observeCapturePush(boundary, 'handoff', () =>
          verifyHandoff({ controls: boundary, desktop, readTimeline, until, capture }));
        assert.equal(await timeline.evaluate(() => globalThis.nativeClock.currentTime), frozen);
        await boundaryClock.click();
        await expect(boundaryClock).toHaveAttribute('aria-pressed', 'false');
      }
      if (suites.references) {
        const writer = await openArchivedFields({desktop,root,openFile,name:'Play'});
        const writerClock = clockButton(writer.page);
        await expect(writerClock).toHaveAttribute('aria-pressed','false');
        await writerClock.click();
        await expect(writerClock).toHaveAttribute('aria-pressed','true');
        linkedRow = await verifyLinkedLabels({desktop,root,until,controls:writer,readTimeline,capture},openArchivedFields);
        assert.equal(await timeline.evaluate(() => globalThis.nativeClock.currentTime), frozen);
        await writerClock.click();
        await expect(writerClock).toHaveAttribute('aria-pressed','false');
        missed = await verifyStats(openArchivedFields, { desktop, root, openFile, readTimeline, until, capture });
        const output = await openArchivedFields({ desktop, root, openFile, name: 'document-output' });
        const outputClock = clockButton(output.page);
        await expect(outputClock).toHaveAttribute('aria-pressed', 'false');
        await outputClock.click();
        await expect(outputClock).toHaveAttribute('aria-pressed', 'true');
        outputRows = await verifyDocumentOutput({ controls: output, desktop, readTimeline, until, capture });
        assert.equal(await timeline.evaluate(() => globalThis.nativeClock.currentTime), frozen);
        await outputClock.click();
        await expect(outputClock).toHaveAttribute('aria-pressed', 'false');
        const flow = await openArchivedFields({ desktop, root, openFile, name: 'guarded-flow' });
        const flowClock = clockButton(flow.page);
        await expect(flowClock).toHaveAttribute('aria-pressed', 'false');
        await flowClock.click();
        await expect(flowClock).toHaveAttribute('aria-pressed', 'true');
        flowRows = await verifyGuardedFlow({ controls: flow, desktop, readTimeline, until, capture });
        assert.equal(await timeline.evaluate(() => globalThis.nativeClock.currentTime), frozen);
        await flowClock.click();
        await expect(flowClock).toHaveAttribute('aria-pressed', 'false');
        const fork = await openArchivedFields({ desktop, root, openFile, name: 'push-fork' });
        const forkClock = clockButton(fork.page);
        await expect(forkClock).toHaveAttribute('aria-pressed', 'false');
        await forkClock.click();
        await expect(forkClock).toHaveAttribute('aria-pressed', 'true');
        forkRows = await verifyPushFork({ controls: fork, desktop, readTimeline, until, capture });
        assert.equal(await timeline.evaluate(() => globalThis.nativeClock.currentTime), frozen);
        await forkClock.click();
        await expect(forkClock).toHaveAttribute('aria-pressed', 'false');
        const delayed = await openArchivedFields({ desktop, root, openFile, name: 'push-clock' });
        const timerClock = clockButton(delayed.page);
        await expect(timerClock).toHaveAttribute('aria-pressed', 'false');
        await timerClock.click();
        await expect(timerClock).toHaveAttribute('aria-pressed', 'true');
        clockRows = await observeCapturePush(delayed, 'delay', () =>
          verifyPushClock({ controls: delayed, desktop, readTimeline, until, capture }));
        assert.equal(await timeline.evaluate(() => globalThis.nativeClock.currentTime), frozen);
        await timerClock.click();
        await expect(timerClock).toHaveAttribute('aria-pressed', 'false');
      }
    }
    let controls = await openArchivedFields({
      desktop, root, openFile, name: stateText ? 'comparison-state' : 'linked-reactive',
    });
    let { page, button } = controls;
    let toggle = clockButton(page);
    const status = page.getByRole('status', { name: '記録の基準時刻' });
    try {
      await expect(toggle).toHaveAttribute('aria-pressed', 'false');
      await expect(status).toHaveText('再生位置で記録');
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-pressed', 'true');
      await expect(status).toBeVisible();
      await expect(status).toHaveText('収録時刻で記録中');
    } catch (error) {
      const snapshot = await capture();
      console.error('Capture clock transition', {
        pressed: await toggle.evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-pressed'))),
        status: await status.allTextContents(),
        sameSession: snapshot?.id === initial.id,
        phase: snapshot?.phase,
        elapsed: snapshot?.elapsedSeconds,
        inputs: snapshot?.inputs.map(({ phase, segmentCount }) => ({ phase, segmentCount })),
      });
      throw error;
    }
    const position = () => timeline.evaluate(() => globalThis.nativeClock.currentTime);
    if (stateText) await checkStateOpacity(controls, until, false);
    const frozen = await position();
    let resumed;
    if (stateText) {
      const result = await resumeCodeWindow({
        desktop, timeline, controls, readTimeline, until, capture,
        reopen: openFile => openArchivedFields({ desktop, root, openFile, name: 'comparison-state' }),
      });
      controls = result.controls;
      resumed = result.clip;
      ({ page, button } = controls);
      toggle = clockButton(page);
      assert.equal(await position(), frozen);
    }
    const tracked = stateText
      ? await verifyActivationLabel({ controls, desktop, until, readTimeline, capture })
      : undefined;
    const batch = stateText
      ? await verifyActiveCodeActions({ controls, desktop, until, readTimeline, capture })
      : undefined;
    const timed = stateText
      ? await verifyConditionalTiming({ controls, desktop, until, readTimeline, capture })
      : undefined;
    const stateCode = stateText
      ? await verifyStateCode({ controls, desktop, until, readTimeline, capture })
      : undefined;
    if (stateText) await expect(toggle).toBeEnabled();
    const before = (await readTimeline()).instances;
    // Keep focus on the same native window for the entire 1.5 s gesture.
    // Re-focusing between labels can make the driver miss the deadline.
    // Verify delivery and focus on every event, then check the saved labels.
    if (stateText) await focusShortcutWindow(desktop, page, until);
    // Observe trusted synthetic input in this disposable window only.
    // No key values, focus changes, waits or per-event calls to main.
    const receipt = stateText && await button('c').evaluateHandle(code => {
      const events = [];
      const start = performance.now();
      const record = e => {
        if (!e.isTrusted || e.key === 'Shift') return;
        events.push([e.type, performance.now() - start,
          code.dataset.codeWindowRecording === 'true', document.hasFocus(),
          e.type === 'click' ? e.target.closest('[data-code-window-button]')?.dataset.codeWindowButton : null]);
      };
      document.addEventListener('click', record, true);
      document.addEventListener('keydown', record, true);
      return () => {
        document.removeEventListener('click', record, true);
        document.removeEventListener('keydown', record, true);
        return events;
      };
    });
    // Resolve the accessible locator before the 1.5 s gesture. Require
    // the same live button to be disabled on the frame with the labels.
    const clockLock = stateText ? await toggle.elementHandle() : undefined;
    const sample = await capture();
    assert.equal(sample.id, initial.id);
    assert.equal(sample.phase, 'recording');
    const start = sample.elapsedSeconds;
    assert.ok(start > frozen + 5);
    const started = performance.now();
    try {
      await button('c').click();
      if (stateText) {
        await applyStateLabels({ ...controls, clockLock }, desktop, until, true);
      } else {
        await until(() => toggle.isDisabled(), 'clock locked while tagging');
        await focusShortcutWindow(desktop, page, until);
      }
      await page.keyboard.press('Shift+C');
    } catch (error) {
      // Sample only after a failure. Don't add IPC in the 1.5 s input window.
      const elapsedMs = performance.now() - started;
      const elapsed = await capture().then(v => v?.elapsedSeconds).catch(() => null);
      const active = await toggle.isDisabled().catch(() => null);
      const prior = new Set(before.map(row => row.id));
      const saved = await readTimeline().catch(() => null);
      const intervals = saved?.instances?.filter(row => !prior.has(row.id))
        .map(row => [row.startTime, row.endTime, row.labels?.length ?? 0]);
      console.error('Capture timed label failure', JSON.stringify({
        elapsedMs, start, elapsed, active, intervals,
      }));
      if (receipt) console.error('Capture input events',
        await receipt.evaluate(read => read()).catch(() => null));
      throw error;
    }
    const inputMs = performance.now() - started;
    const confirmation = await capture();
    await clockLock?.dispose();
    assert.equal(confirmation.id, initial.id);
    assert.equal(confirmation.phase, 'recording');
    const stop = confirmation.elapsedSeconds;
    assert.ok(stop >= start);
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await until(async () => (await readTimeline())?.instances.length === before.length + 1,
      'automatic completion while the playhead remains paused');
    const saved = (await readTimeline()).instances;
    const realtime = saved.find((item) => !before.some((old) => old.id === item.id));
    assert.equal(realtime.actionName, clip.actionName);
    if (receipt) {
      const events = await receipt.evaluate(read => read());
      console.log('Capture timed inputs', JSON.stringify({
        inputMs, start, stop, interval: [realtime.startTime, realtime.endTime],
        events,
      }));
      await receipt.dispose();
      assert.deepEqual(events.map(([type]) => type), [
        'click', 'click', 'click', 'click', 'keydown', 'keydown', 'keydown',
        'keydown', 'click', 'keydown', 'click', 'keydown', 'keydown',
      ]);
      const clicked = events.filter(event => event[0] === 'click').map(event => event[4]);
      const targets = [button('c'), button('n'), button('d'), button('b'), controls.pairedPointer(), button('u')];
      assert.deepEqual(clicked, await Promise.all(targets.map(node => node.getAttribute('data-code-window-button'))),
        'each timed click must hit its intended label or Code');
      assert.ok(events.every(event => event[3]), 'Code Window kept focus for every input');
      assert.ok(events.at(-1)[1] - events[0][1] < 1500, 'deliver the final label before Lag expires');
    }
    assert.deepEqual(realtime.labels, clip.labels);
    if (stateText) await checkStateOpacity(controls, until, false);
    assert.ok(realtime.startTime + 1.25 >= start - 0.5 && realtime.startTime + 1.25 <= stop);
    assert.ok(Math.abs(realtime.endTime - realtime.startTime - 2.75) < 0.001);
    assert.deepEqual(saved.filter(item => item.id !== realtime.id), before);
    assert.equal(await paused(), true);
    assert.equal(await position(), frozen);
    if (stateText) await controls.checkCount(until, saved);
    await controls.unchanged();
    console.log('PASS native Capture clock', frozen, realtime.startTime, realtime.endTime, {inputMs});
    // Run only after all ten on-time inputs were confirmed. Repeat the same
    // sequence except that the final three inputs follow observed completion.
    // No change to the interval, action sequence or normal capture assertions.
    let expired;
    let confirmed = saved;
    if (stateText && process.argv.includes('--capture-expired-control')) {
      await button('c').click();
      await until(() => toggle.isDisabled(), 'control clock locked');
      const startedAt = performance.now();
      await applyStateLabels(controls, desktop, until, true, async () => {
        assert.equal(await toggle.isDisabled(), true, 'Jump must precede the expiry');
        await until(async () => (await readTimeline())?.instances.length === saved.length + 1,
          'automatic save before late input');
        await until(() => toggle.isEnabled(), 'control interval finished');
        await checkStateOpacity(controls, until, false);
        confirmed = (await readTimeline()).instances;
        expired = confirmed.find(row => !saved.some(s => s.id === row.id));
        assert.equal(expired.actionName, realtime.actionName);
        assert.ok(Math.abs(expired.endTime - expired.startTime - 2.75) < .001);
        assert.deepEqual(confirmed.filter(row => row.id !== expired.id), saved);
        const expected = realtime.labels.filter(l => !['Area', 'Side', 'Set Piece'].includes(l.group));
        assert.equal(expected.length, 7);
        assert.deepEqual(expired.labels, expected);
      });
      await focusShortcutWindow(desktop, page, until);
      await page.keyboard.press('Shift+C');
      await controls.checkCount(until, confirmed);
      assert.deepEqual((await readTimeline()).instances, confirmed);
      await controls.unchanged();
      console.log('PASS expired-input control: same first seven, three late commands inert', {
        elapsedMs: performance.now() - startedAt, interval: [expired.startTime, expired.endTime],
      });
    }
    let hidden;
    if (stateText) {
      const { captureOffscreen } = await import('./e2e-recording-destination.mjs');
      hidden = await captureOffscreen({desktop,root,front:page,until,capture,readCollection,frozen,before:confirmed});
      assert.equal(await position(), frozen);
    }
    return { guardRows, settingsRows, linkRows, hidden, expired, missed, review: clip, realtime, stateCode, timed, batch, resumed, tracked, pushed, group, named, reviewRows, sharedRows, possessionRows, writerRows, exitRows, choiceRows, paletteRows, periodRows, zoneRows, manualRows, boundaryRows, linkedRow, outputRows, flowRows, forkRows, clockRows };
  }
  return clip;
}


// useCaptureCodingClock retains the interrupted session until explicit
// release. Clearing the selection can remove the toggle with the session ID,
// or leave a valid clock unpressed. Read one DOM snapshot for both outcomes.
export function captureClockReleased(nodes) {
  return nodes.length === 0 ||
    (nodes.length === 1 && nodes[0].getAttribute('aria-pressed') === 'false');
}

// The fixture loses an input while rewound. Never silently interpret the
// user's next key on another clock, even if remaining inputs keep recording.
export async function verifyInterruptedClock(desktop, pkg) {
  const page = desktop.windows().find(p => p.url().includes('#/coding-panel'));
  const toggle = page.getByRole('button', { name: 'Capture（収録時刻で記録）' });
  await page.getByText(/収録時刻での記録を終了しました/).waitFor();
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  const file = join(pkg, 'timeline.json');
  const before = await fs.readFile(file);
  await focusShortcutWindow(desktop, page, until);
  await page.keyboard.press('c');
  await toggle.click({ timeout: 3000 });
  await until(() => toggle.evaluateAll(captureClockReleased), 'Capture explicitly released');
  assert.deepEqual(await fs.readFile(file), before);
}
