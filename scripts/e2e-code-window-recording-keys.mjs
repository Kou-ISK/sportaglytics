import assert from 'node:assert/strict';

export async function assignRecordingKeys(code, inspector, {
  letter='c',current='未設定',actionKey=letter,labelKey='Shift+'+letter.toUpperCase(),
  observe=()=>{}, ids, gesture='double-click',
}={}) {
  const local=code.locator('[data-code-window-button]:not([data-code-window-button^="native-ref-"])');
  async function assign(index,key,role) {
    const step=name=>observe(role+'-'+name);
    const button=ids ? code.locator('[data-code-window-button="'+ids[index]+'"]') : local.nth(index);
    step('open-inspector');
    if(gesture==='context-menu') await button.click({button:'right'});
    else await button.dblclick();
    step('basic-tab');
    await inspector.getByRole('tab',{name:'基本',exact:true}).click();
    const capture=inspector.getByRole('button',{name:'ホットキーを設定'});
    step('initial-key');
    await capture.getByText(current==='未設定'?current:/C$/).waitFor();
    step('activate-capture');
    if(gesture==='context-menu') await capture.click();
    else { await capture.focus(); await capture.press('Enter'); }
    step('await-capture');
    const prompt=capture.getByText('キーを押してください...',{exact:true});
    await prompt.waitFor();
    step('send-key');
    await code.keyboard.press(key);
    step('key-accepted');
    await prompt.waitFor({state:'hidden'});
    step('close-inspector');
    await inspector.getByRole('button',{name:'閉じる'}).click();
  }
  await assign(0,actionKey,'action');
  await assign(1,labelKey,'label');
}

export async function verifySelectedLabelShortcut({
  code,
  timeline,
  readTimeline,
  manualLabelKey = 'Shift+V',
  until,
}) {
  const beforeLabel = await readTimeline();
  const selected = beforeLabel.instances.find(
    (item) => item.actionName === 'Away Club Lineout',
  );
  assert.ok(selected);
  await timeline.getByTestId('timeline-instance-' + selected.id).click();
  await code.getByRole('button', { name: 'ラベル', exact: true }).click();
  await code.keyboard.press(manualLabelKey);
  await until(
    async () =>
      (await readTimeline())?.instances
        .find((item) => item.id === selected.id)
        ?.labels.some(
          (tag) =>
            tag.group === 'Set Piece' && tag.name === 'Edited anchor Feed',
        ),
    'label shortcut applied to the selected saved scene',
  );
  const afterLabel = await readTimeline();
  assert.deepEqual(afterLabel.rows, beforeLabel.rows);
  assert.deepEqual(
    afterLabel.instances.map((item) => item.id),
    beforeLabel.instances.map((item) => item.id),
  );
  for (const item of afterLabel.instances) {
    const previous = beforeLabel.instances.find(
      (entry) => entry.id === item.id,
    );
    if (item.id === selected.id) {
      assert.deepEqual({ ...item, labels: previous.labels }, previous);
      assert.deepEqual(
        item.labels.map((tag) => [tag.group, tag.name]),
        [
          ['Set Piece', 'Away Club Throw'],
          ['Set Piece', 'Edited anchor Feed'],
        ],
      );
    } else {
      assert.deepEqual(item, previous);
    }
  }
  return afterLabel;
}

export async function verifyColdImportedLabel({
  desktop, editedPath, open, afterLabel, reopenedMatch, until, readTimeline, importedLabelKey,
}) {
  await desktop.evaluate(({ dialog }, filePath) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] });
  }, editedPath);
  const coldWindow = desktop.waitForEvent('window', { timeout: 15000 });
  await open();
  const coldCode = await coldWindow;
  const coldTarget = afterLabel.instances.find(i => i.actionName === 'Edited anchor Scrum');
  await reopenedMatch.getByTestId('timeline-instance-' + coldTarget.id).click();
  await coldCode.getByRole('button', { name: 'ラベル', exact: true }).click();
  await coldCode.keyboard.press(importedLabelKey);
  await until(async () => (await readTimeline())?.instances.find(i => i.id === coldTarget.id)?.labels.some(l => l.group === 'Set Piece' && l.name === 'Away Club Throw'), 'inherited label from cold-opened Code Window');
  const updated = await readTimeline();
  assert.deepEqual(updated.rows, afterLabel.rows);
  const changed = updated.instances.find(scene => scene.id === coldTarget.id);
  assert.deepEqual({ ...changed, labels: coldTarget.labels }, coldTarget);
  assert.deepEqual(changed.labels.slice(0, -1), coldTarget.labels);
  assert.deepEqual([changed.labels.at(-1).group, changed.labels.at(-1).name], ['Set Piece', 'Away Club Throw']);
  assert.deepEqual(updated.instances.map(scene => scene.id === coldTarget.id ? coldTarget : scene), afterLabel.instances);
}
