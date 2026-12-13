import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { join } from 'node:path';
import { workingDocument } from './e2e-native-working-path.mjs';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';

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
  const original = async (name) => {
    const source = join(root, name + '.CWcode2SC');
    const bytes = Buffer.from(
      await fs.readFile(
        new URL(
          '../electron/src/sportscodeWindow/' + name + '.synthetic.b64',
          import.meta.url,
        ),
        'utf8',
      ),
      'base64',
    );
    await fs.writeFile(source, bytes);
    const working = await workingDocument(desktop, source);
    const page = await openFile(source, working);
    const { layout } = JSON.parse(await fs.readFile(working, 'utf8'));
    const button = (keys) => {
      const entry = layout.buttons.find(
        (b) => b.nativeOrigin?.shortcut?.keys === keys,
      );
      assert.equal(entry.type, 'native');
      assert.equal(entry.hotkey, undefined);
      return page.locator('[data-code-window-button="' + entry.id + '"]');
    };
    return {
      page,
      button,
      unchanged: async () => assert.deepEqual(await fs.readFile(source), bytes),
    };
  };
  const fields = await original('script-fields');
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

  const reactive = await original('reactive-recording');
  const before = (await readTimeline()).instances;
  await seek(4);
  await focusShortcutWindow(desktop, reactive.page, until);
  await reactive.button('c').click();
  await seek(5);
  await focusShortcutWindow(desktop, reactive.page, until);
  await reactive.page.keyboard.press('c');
  // At 6s the fixed interval would already have ended. The label must be
  // inside the single extended interval and the original start must survive.
  await seek(6);
  await focusShortcutWindow(desktop, reactive.page, until);
  await reactive.page.keyboard.press('Shift+C');
  await focusShortcutWindow(desktop, timeline, until);
  await timeline.keyboard.press('Space');
  await until(
    async () => (await readTimeline()).instances.length === before.length + 1,
    'reactivated interval saved',
  );
  await timeline.keyboard.press('Space');
  await until(
    async () => video.evaluate((v) => v.paused),
    'pause after reactivation',
  );
  const after = (await readTimeline()).instances;
  const fresh = after.filter((c) => !before.some((old) => old.id === c.id));
  assert.equal(fresh.length, 1);
  const [clip] = fresh;
  assert.equal(clip.actionName, 'Away input Lineout');
  assert.ok(Math.abs(clip.startTime - 2.75) < 0.04, String(clip.startTime));
  assert.ok(Math.abs(clip.endTime - 6.5) < 0.04, String(clip.endTime));
  assert.deepEqual(clip.labels, [
    { group: 'Set Piece', name: 'Away input Throw' },
  ]);
  assert.deepEqual(
    after.filter((c) => c.id !== clip.id),
    before,
  );
  await reactive.unchanged();
  console.log(
    'Native fields: script-supplied name and group, pointer + assigned key, single extended interval passed',
  );
}
