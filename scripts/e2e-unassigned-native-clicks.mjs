import { workingDocument } from './e2e-native-working-path.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { join } from 'node:path';

const button = (page, id) =>
  page.locator('[data-code-window-button="' + id + '"]');

export async function verifyUnassignedNativeClicks({
  root, desktop,
  openFile,
  record,
  readTimeline,
}) {
  const source = join(root, 'Unassigned.CWcode2SC');

  const bytes = Buffer.from(
    await fs.readFile(
      new URL(
        '../electron/src/sportscodeWindow/unassigned-recording.synthetic.b64',
        import.meta.url,
      ),
      'utf8',
    ),
    'base64',
  );
  await fs.writeFile(source, bytes);
  const destination = await workingDocument(desktop, source);
  const page = await openFile(source, destination);
  const saved = await fs.readFile(destination);
  const { layout } = JSON.parse(saved);
  assert.equal(layout.buttons.length, 6);
  assert.ok(
    layout.buttons.every(
      (b) => b.type === 'native' && !b.nativeOrigin.shortcut && !b.hotkey,
    ),
  );
  assert.equal(
    layout.buttons.find((b) => b.name === 'Away input').nativeOrigin
      .shortcutReadStatus,
    'unreadable',
  );
  assert.equal(
    layout.buttons.find((b) => b.name === 'Away lineout').nativeOrigin
      .shortcutReadStatus,
    'unassigned',
  );
  const actionId = layout.buttons.find((b) => b.name === 'Away lineout').id;
  const labelId = layout.buttons.find((b) => b.name === 'Throw').id;
  const clip = await record(
    page,
    button(page, actionId),
    button(page, labelId),
    'Away input Lineout',
    ['Set Piece', 'Away input Throw'],
  );
  return {
    source,
    bytes,
    destination,
    saved,
    actionId,
    labelId,
    clip,
    snapshot: await readTimeline(),
  };
}

export async function verifyColdUnassignedClicks(
  app,
  state,
  until,
  readTimeline,
) {
  const timeline =
    app.windows().find((page) => page.url().endsWith('#/timeline')) ??
    (await app.waitForEvent('window', {
      predicate: async (page) => {
        await page.waitForLoadState('domcontentloaded');
        return page.url().endsWith('#/timeline');
      },
    }));
  await timeline.getByTestId('timeline-instance-' + state.clip.id).waitFor();
  const persisted = await readTimeline();
  assert.deepEqual(persisted, state.snapshot);
  // Other synthetic recordings can share a row or overlap this interval.
  // Compare by ID against the checked archive-specific result from before
  // the unassigned control, including every grouped and ungrouped label.
  const reactive = state.reactiveClip;
  await timeline.getByTestId('timeline-instance-' + reactive.id).waitFor();
  assert.deepEqual(
    persisted.instances.find((item) => item.id === reactive.id),
    reactive,
    'original reactive recording survived the next document and restart',
  );
  // This row contains one scene. Other synthetic rows deliberately have overlapping scenes.
  const targets = state.snapshot.instances.filter(
    (clip) => clip.actionName === 'New Away Club Lineout',
  );
  assert.equal(targets.length, 1);
  const [target] = targets;
  assert.ok(
    !target.labels.some(
      (label) =>
        label.group === 'Set Piece' && label.name === 'Away input Throw',
    ),
  );
  await timeline.getByTestId('timeline-instance-' + target.id).click();
  const opened = app.waitForEvent('window', {
    predicate: async (page) => {
      await page.waitForLoadState('domcontentloaded');
      return page.url().includes('coding-panel');
    },
  });
  await app.evaluate(({ dialog, Menu }, path) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [path],
    });
    Menu.getApplicationMenu().getMenuItemById('open-code-window-file').click();
  }, state.destination);
  const panel = await opened;
  await panel.getByRole('button', { name: 'ラベル', exact: true }).click();
  await button(panel, state.actionId).click();
  await button(panel, state.labelId).click();
  await until(
    async () =>
      (await readTimeline()).instances
        .find((clip) => clip.id === target.id)
        ?.labels?.some(
          (label) =>
            label.name === 'Away input Throw' && label.group === 'Set Piece',
        ),
    'unassigned label click on the selected cold-reopened instance',
  );
  const after = await readTimeline();
  const updated = after.instances.find((clip) => clip.id === target.id);
  assert.deepEqual(updated, {
    ...target,
    labels: [
      ...(target.labels ?? []),
      { group: 'Set Piece', name: 'Away input Throw' },
    ],
  });
  assert.deepEqual(
    after.instances.filter((clip) => clip.id !== target.id),
    state.snapshot.instances.filter((clip) => clip.id !== target.id),
  );
  assert.deepEqual(after.rows, state.snapshot.rows);
  assert.deepEqual(await fs.readFile(state.source), state.bytes);
  assert.deepEqual(await fs.readFile(state.destination), state.saved);
  console.log(
    'Unassigned native buttons: ordinary clicks recorded a code and grouped label; cold reopen restored the same ID and times; Label Mode changed only the selected scene; no key was added.',
  );
}
