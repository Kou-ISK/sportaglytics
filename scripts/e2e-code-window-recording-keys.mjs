import assert from 'node:assert/strict';

export async function assignRecordingKeys(code, inspector) {
  const localButtons = code.locator(
    '[data-code-window-button]:not([data-code-window-button^="native-ref-"])',
  );
  const assignKey = async (button, key) => {
    await button.dblclick();
    await inspector.getByRole('tab', { name: '基本', exact: true }).click();
    const capture = inspector.getByRole('button', { name: 'ホットキーを設定' });
    await capture.getByText('未設定', { exact: true }).waitFor();
    await capture.focus();
    await capture.press('Enter');
    await capture.getByText('キーを押してください...', { exact: true }).waitFor();
    await code.keyboard.press(key);
    await capture.getByText(/C/).waitFor();
    await inspector.getByRole('button', { name: '閉じる' }).click();
  };
  await assignKey(localButtons.nth(0), 'c');
  await assignKey(localButtons.nth(1), 'Shift+C');
}

export async function verifySelectedLabelShortcut({
  code,
  timeline,
  readTimeline,
  until,
}) {
  const beforeLabel = await readTimeline();
  const selected = beforeLabel.instances.find(
    (item) => item.actionName === 'Away Club Lineout',
  );
  assert.ok(selected);
  await timeline.getByTestId('timeline-instance-' + selected.id).click();
  await code.getByRole('button', { name: 'ラベル', exact: true }).click();
  await code.keyboard.press('Shift+C');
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
