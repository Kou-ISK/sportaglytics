import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

/** Uses the real detached code window, common seek command and persisted timeline. */
export const exerciseMultiClipCoding = async (
  app,
  main,
  timeline,
  timelinePath,
) => {
  await main.evaluate(() => window.electronAPI.codingPanelWindow.openWindow());
  let panel;
  for (let attempt = 0; attempt < 100; attempt++) {
    panel = app.windows().find((page) => page.url().includes('#/coding-panel'));
    if (panel) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(panel, 'detached coding panel opens');
  await panel.getByRole('button', { name: 'コード', exact: true }).waitFor();
  const loadCodingLayout = (name) => {
    window.electronAPI.codingPanelWindow.sendCommand({
      type: 'layout-updated',
      layout: {
        id: 'coding-clock',
        name: 'Coding clock',
        canvasWidth: 400,
        canvasHeight: 340,
        buttons: [
          {
            id: 'shared',
            type: 'label',
            name: 'Phase',
            labelValue: 'Open',
            x: 20,
            y: 200,
            width: 140,
            height: 50,
          },
          {
            id: 'restricted',
            type: 'label',
            name: 'Result',
            labelValue: 'Won',
            labelTargetMode: 'linked',
            hotkey: 'J',
            x: 200,
            y: 200,
            width: 140,
            height: 50,
          },
          {
            id: 'record',
            type: 'action',
            name: 'Recorded',
            x: 20,
            y: 20,
            width: 140,
            height: 60,
            hotkey: 'Q',
          },
          {
            id: 'secondary',
            type: 'action',
            name,
            x: 200,
            y: 20,
            width: 140,
            height: 60,
          },
          {
            id: 'side-a',
            type: 'action',
            name: 'Possession A',
            x: 20,
            y: 110,
            width: 140,
            height: 60,
            hotkey: 'V',
          },
          {
            id: 'side-b',
            type: 'action',
            name: 'Possession B',
            x: 200,
            y: 110,
            width: 140,
            height: 60,
            hotkey: 'B',
          },
          {
            id: 'side-c',
            type: 'action',
            name: 'Possession C',
            x: 20,
            y: 270,
            width: 140,
            height: 50,
            hotkey: 'X',
          },
        ],
        buttonLinks: [
          {
            id: 'secondary-only',
            fromButtonId: 'secondary',
            toButtonId: 'restricted',
            type: 'exclusive',
          },
          {
            id: 'switch-side',
            fromButtonId: 'side-a',
            toButtonId: 'side-b',
            type: 'exclusive',
          },
          {
            id: 'switch-side-ac',
            fromButtonId: 'side-c',
            toButtonId: 'side-a',
            type: 'exclusive',
          },
          {
            id: 'switch-side-bc',
            fromButtonId: 'side-b',
            toButtonId: 'side-c',
            type: 'exclusive',
          },
          {
            id: 'stop-secondary',
            fromButtonId: 'record',
            toButtonId: 'secondary',
            type: 'deactivate',
          },
        ],
      },
    });
    window.electronAPI.codingPanelWindow.sendCommand({
      type: 'set-mode',
      mode: 'code',
    });
  };
  await panel.evaluate(loadCodingLayout, 'Secondary');
  const button = panel.locator('[data-code-window-button="record"]');
  await button.waitFor();
  const seek = async (time) => {
    await timeline.evaluate(
      (target) =>
        new Promise((resolve, reject) => {
          const api = window.electronAPI.timelineWindow;
          const timer = setTimeout(() => {
            off();
            reject(new Error('Common clock did not seek'));
          }, 10000);
          const off = api.onClock((clock) => {
            if (Math.abs(clock.currentTime - target) > 0.01) return;
            clearTimeout(timer);
            off();
            resolve();
          });
          api.sendCommand({ type: 'seek', time: target });
        }),
      time,
    );
    await main.waitForFunction((target) => {
      const video = document.querySelector('#video_0 video');
      if (target >= 12) return !video;
      const expectedSource = target < 6 ? 'A.mp4' : 'B.mp4';
      return (
        video?.currentSrc.endsWith(expectedSource) &&
        !video.seeking &&
        video.readyState >= 2 &&
        Math.abs(video.currentTime - (target < 6 ? target : target - 6)) < 0.12
      );
    }, time);
  };
  const toggle = async (keyboard, active) => {
    await panel.bringToFront();
    if (keyboard) await panel.keyboard.press('q');
    else await button.click();
    // MUI removes icon test IDs in production builds; this is the recording dot.
    await button.locator('svg').waitFor({
      state: active ? 'visible' : 'detached',
    });
  };
  try {
    for (const [start, end, keyboard] of [
      [1, 2, false], // First source remains unchanged.
      [4.5, 7.5, false], // Recording crosses A -> B, whose source clock restarts.
      [8, 9.5, false], // Both endpoints in the second source.
      [10, 11, true], // Configured coding hotkey in the detached window.
      [12.5, 13.5, false], // Angle 1 has ended, but angle 2 still has footage.
    ]) {
      const before = JSON.parse(await fs.readFile(timelinePath, 'utf8'))
        .instances.length;
      await seek(start);
      console.log(`Coding interval ${start}-${end}: start`);
      await toggle(keyboard, true);
      if (start === 1) {
        // Only the non-target row is open.
        await panel.locator('[data-code-window-button="shared"]').click();
        await panel.keyboard.press('j');
      }
      await seek(end);
      await toggle(keyboard, false);
      if (start === 1)
        await panel.locator('[data-code-window-button="restricted"]').click();
      let document;
      for (let attempt = 0; attempt < 100; attempt++) {
        try {
          document = JSON.parse(await fs.readFile(timelinePath, 'utf8'));
          if (document.instances.length > before) break;
        } catch (error) {
          if (!(error instanceof SyntaxError)) throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      assert.equal(
        document.instances.length,
        before + 1,
        'one persisted instance per completed recording',
      );
      const recorded = document.instances.at(-1);
      assert.equal(recorded.actionName, 'Recorded');
      assert.ok(
        Math.abs(recorded.startTime - start) < 0.02,
        `recorded start must use package clock: expected ${start}, received ${recorded.startTime}`,
      );
      assert.ok(
        Math.abs(recorded.endTime - end) < 0.02,
        `recorded end must use package clock: expected ${end}, received ${recorded.endTime}`,
      );
      await timeline.getByTestId(`timeline-instance-${recorded.id}`).waitFor();
    }
    console.log(
      'Cross-clip, second-half, hotkey and missing-primary coding persisted on the common Timeline',
    );
    const secondary = panel.locator('[data-code-window-button="secondary"]');
    await seek(8);
    await secondary.click();
    await secondary.locator('svg').waitFor();
    await seek(9);
    await toggle(false, true);
    await secondary.locator('svg').waitFor({ state: 'detached' });
    await seek(9.5);
    await secondary.click();
    await secondary.locator('svg').waitFor();
    // Two codes active. Ordinary labels go to both, exclusive labels only
    // to their designated code. Neither label should end a recording.
    await panel.locator('[data-code-window-button="shared"]').click();
    await panel.keyboard.press('j');
    await button.locator('svg').waitFor({ state: 'visible', timeout: 3000 });
    await secondary.locator('svg').waitFor({ state: 'visible', timeout: 3000 });
    await seek(10);
    await toggle(false, false);
    assert.equal(
      await secondary.locator('svg').count(),
      1,
      'stopping the source must leave the reactivated target recording',
    );
    await seek(11);
    await secondary.click();
    await secondary.locator('svg').waitFor({ state: 'detached' });
    let linkedIntervals;
    for (let attempt = 0; attempt < 100; attempt++) {
      linkedIntervals = JSON.parse(
        await fs.readFile(timelinePath, 'utf8'),
      ).instances.filter((instance) => instance.actionName === 'Secondary');
      if (linkedIntervals.length === 2) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.deepEqual(
      linkedIntervals.map(({ startTime, endTime }) => [startTime, endTime]),
      [
        [8, 9],
        [9.5, 11],
      ],
      'deactivate links fire only on source activation',
    );
    console.log('Detached Code Window deactivate link activation edge passed');

    await seek(11.25);
    await secondary.click();
    await secondary.locator('svg').waitFor();
    await panel.evaluate(loadCodingLayout, 'Renamed target');
    await secondary.getByText('Renamed target', { exact: true }).waitFor();
    await seek(11.75);
    await toggle(false, true);
    await seek(12.75);
    await toggle(false, false);
    let stopped;
    for (let attempt = 0; attempt < 100; attempt++) {
      const { instances } = JSON.parse(await fs.readFile(timelinePath, 'utf8'));
      stopped = instances.filter(
        (item) => item.actionName === 'Secondary' && item.startTime === 11.25,
      );
      if (stopped.length) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.deepEqual(
      stopped.map((item) => item.endTime),
      [11.75],
      'stop the renamed target once on its original row',
    );
    console.log(
      'Directed stop preserved the original row and switch time after rename',
    );

    const savedCodes = JSON.parse(
      await fs.readFile(timelinePath, 'utf8'),
    ).instances;
    const labelsAt = (row, start, end) => {
      const matches = savedCodes.filter(
        (item) =>
          item.actionName === row &&
          item.startTime === start &&
          item.endTime === end,
      );
      assert.equal(matches.length, 1, row);
      return (matches[0].labels ?? [])
        .map(({ group, name }) => [group, name])
        .sort();
    };
    assert.deepEqual(labelsAt('Recorded', 1, 2), [['Phase', 'Open']]);
    assert.deepEqual(labelsAt('Recorded', 9, 10), [['Phase', 'Open']]);
    assert.deepEqual(labelsAt('Secondary', 8, 9), []);
    assert.deepEqual(labelsAt('Secondary', 9.5, 11), [
      ['Phase', 'Open'],
      ['Result', 'Won'],
    ]);
    console.log(
      'Two active codes: shared label on both and exclusive label only on the designated interval',
    );

    // An explicit local .stcw rule, never an inferred Hudl link type.
    const sideA = panel.locator('[data-code-window-button="side-a"]');
    const sideB = panel.locator('[data-code-window-button="side-b"]');
    const sideC = panel.locator('[data-code-window-button="side-c"]');
    for (const [time, key, active] of [
      [1.25, null, 'A'],
      [3.5, 'b', 'B'],
      [6.25, 'v', 'A'],
      [8.5, null, 'none'],
      [8.75, 'v', 'A'],
      [9.25, 'x', 'C'],
      [10.25, null, 'A'],
      [11.25, 'v', 'none'],
    ]) {
      await seek(time);
      await panel.bringToFront();
      if (key) await panel.keyboard.press(key);
      else await sideA.click();
      for (const [side, control] of [
        ['A', sideA],
        ['B', sideB],
        ['C', sideC],
      ])
        await control.locator('svg').waitFor({
          state: active === side ? 'visible' : 'detached',
          timeout: 5000,
        });
    }
    let possession;
    for (let attempt = 0; attempt < 100; attempt++) {
      const saved = JSON.parse(await fs.readFile(timelinePath, 'utf8'));
      possession = saved.instances
        .filter((item) =>
          ['Possession A', 'Possession B', 'Possession C'].includes(
            item.actionName,
          ),
        )
        .sort((a, b) => a.startTime - b.startTime);
      if (possession.length >= 6) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.deepEqual(
      possession.map(({ actionName, startTime, endTime }) => [
        actionName,
        startTime,
        endTime,
      ]),
      [
        ['Possession A', 1.25, 3.5],
        ['Possession B', 3.5, 6.25],
        ['Possession A', 6.25, 8.5],
        ['Possession A', 8.75, 9.25],
        ['Possession C', 9.25, 10.25],
        ['Possession A', 10.25, 11.25],
      ],
    );
    assert.equal(new Set(possession.map((item) => item.id)).size, 6);
    console.log(
      'Local exclusive possession: A-B-A and A-C-A saved with exact boundaries and no restricted-label spill',
    );
  } finally {
    // Invoke from the owner so the closing panel cannot destroy the reply context.
    await main.evaluate(() =>
      window.electronAPI.codingPanelWindow.closeWindow(),
    );
  }
};
