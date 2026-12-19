import assert from 'node:assert/strict';

// Chromium composition is a trusted renderer input, not an OS candidate window.
// The expanded archive assigns Shift+> and Control+Shift+F8. Both chords are
// also exercised outside the editor by the surrounding direct-open test.
async function compose(timeline, note) {
  const session = await timeline.context().newCDPSession(timeline);
  try {
    await note.fill('');
    await note.evaluate((node) => {
      const events = [];
      node.addEventListener('keydown', (event) => {
        if (event.isComposing && event.isTrusted) events.push(event.code);
      });
      node.addEventListener('compositionend', () => events.push('end'));
      node.__compositionEvidence = events;
    });
    await session.send('Input.imeSetComposition', {
      text: 'へんかん',
      selectionStart: 4,
      selectionEnd: 4,
    });
    for (const [code, key, windowsVirtualKeyCode, modifiers] of [
      ['Space', ' ', 32, 0],
      ['Period', '>', 190, 8],
      ['F8', 'F8', 119, 10],
      ['Enter', 'Enter', 13, 0],
    ]) {
      const event = { code, key, windowsVirtualKeyCode, modifiers };
      await session.send('Input.dispatchKeyEvent', {
        ...event,
        type: 'rawKeyDown',
      });
      await session.send('Input.dispatchKeyEvent', { ...event, type: 'keyUp' });
    }
    await session.send('Input.insertText', { text: '変換' });
    assert.deepEqual(
      await note.evaluate((node) => node.__compositionEvidence),
      ['Space', 'Period', 'F8', 'Enter', 'end'],
    );
    assert.equal(await note.inputValue(), '変換');
    assert.ok(await note.evaluate((node) => document.activeElement === node));
  } finally {
    await session.detach();
  }
}

export async function verifyTimelineComposition({
  desktop,
  main,
  otherMain,
  timeline,
  original,
  readTimeline,
  until,
}) {
  const target = original.instances.find(
    (item) => item.actionName === 'New Away Club Lineout',
  );
  assert.ok(target && !target.memo);
  const item = timeline.getByTestId('timeline-instance-' + target.id);
  await item.press('Enter');
  const dialog = timeline.getByRole('dialog');
  const note = dialog.getByRole('textbox', { name: 'ノート', exact: true });
  await note.waitFor();
  // Observe the real bridge without substituting a receiver or modifying delivery.
  const monitor = await desktop.evaluateHandle(({ ipcMain }) => {
    const commands = [];
    const channel = 'timeline-window:command';
    const collect = (_event, command) => {
      if (command.type === 'hotkey-key-down') commands.push(command.hotkeyId);
      if (command.type === 'update-item') commands.push('edit-' + command.id);
    };
    ipcMain.on(channel, collect);
    return { commands, stop: () => ipcMain.off(channel, collect) };
  });
  const commands = () => monitor.evaluate((log) => log.commands);
  const observe = (page) =>
    page.locator('#video_0_html5_api').evaluate((v) => {
      if (!v.paused) throw Error('Expected both packages to be paused');
      v.__plays = 0;
      v.addEventListener('play', () => v.__plays++);
      return v.currentTime;
    });
  const inspect = (page) =>
    page
      .locator('#video_0_html5_api')
      .evaluate((v) => [v.__plays, v.paused, v.currentTime]);
  try {
    const before = await observe(main);
    const idle = await observe(otherMain);
    await compose(timeline, note);
    assert.deepEqual(await commands(), []);
    assert.deepEqual((await readTimeline()).instances, original.instances);
    assert.deepEqual(await inspect(main), [0, true, before]);
    assert.deepEqual(await inspect(otherMain), [0, true, idle]);

    await dialog.getByRole('button', { name: '保存', exact: true }).click();
    // No intervening click, focus, render wait or manual media control.
    await timeline.keyboard.press('Space');
    await until(async () => {
      const [plays, paused, time] = await inspect(main);
      return plays === 1 && !paused && time > before + 0.1;
    }, 'first Space after Timeline Save played the owning movie once');
    assert.deepEqual(await commands(), ['edit-' + target.id, 'play-pause']);
    assert.deepEqual(await inspect(otherMain), [0, true, idle]);
    await timeline.keyboard.press('Space');
    await until(
      async () => (await inspect(main))[1],
      'pause after Timeline Save',
    );
    const expected = original.instances.map((row) =>
      row.id === target.id ? { ...row, memo: '変換' } : row,
    );
    await until(
      async () =>
        (await readTimeline())?.instances.some(
          (row) => row.id === target.id && row.memo === '変換',
        ),
      'saved composed note',
    );
    assert.deepEqual((await readTimeline()).instances, expected);
    assert.deepEqual(await inspect(otherMain), [0, true, idle]);
    assert.deepEqual(await commands(), [
      'edit-' + target.id,
      'play-pause',
      'play-pause',
    ]);
    console.log(
      'PASS Timeline composition, explicit Save and first Space isolated to one match',
    );
  } finally {
    await monitor.evaluate((log) => {
      log.stop();
    });
    await monitor.dispose();
  }
}
