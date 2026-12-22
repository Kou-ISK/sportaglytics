import assert from 'node:assert/strict';
import { expect } from 'playwright/test';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';
import { pushSession } from './e2e-native-push.mjs';

export async function verifyZoneLabels(options) {
  const { controls, desktop, readTimeline, until, capture, at } = options;
  const { before, button, press, page } = await pushSession(options);
  const prior = new Set(before.map(c => c.id));
  const read = async added => {
    await until(async () => (await readTimeline())?.instances.length === before.length + added,
      'zone rows ' + added);
    return (await readTimeline()).instances;
  };
  const label = async (key, byKey) => {
    if (!byKey) return button(key).click();
    await focusShortcutWindow(desktop, page, until);
    await page.keyboard.press(key);
  };
  const keyboard = !!capture || at === 10;
  const waiting = () => expect(button('g')).toHaveAttribute('title', /条件待ち/);
  await waiting();
  await press(0,'s',true,keyboard);
  await label('f',!keyboard);
  await press(1,'s',false,!keyboard);
  await press(2,'m',true,!keyboard);
  await press(3,'m',false,keyboard);
  const rows = await read(2);
  const boundaries = rows.filter(c => c.actionName === 'Zone boundary');
  assert.deepEqual(boundaries.find(c => !prior.has(c.id)).labels,[{group:'Side',name:'Inside'}]);
  const last = Math.max(...boundaries.map(c => c.startTime));
  const count = rows.filter(c => c.actionName === 'Zone tally' && c.startTime >= last).length;
  const name = (count + 1) + '. Wing';
  for (const [i,key,row,number] of [[0,'h','Inbound',boundaries.length],[1,'k','Outbound',0]]) {
    const byKey = i ? !keyboard : keyboard;
    const low = await press(4 + 2*i,key,true,byKey);
    await expect(button('g').locator('[data-code-window-title]')).toHaveText(name);
    await label('f',byKey);
    await label('g',!byKey);
    const high = await press(5 + 2*i,key,false,!byKey);
    await waiting();
    const event = (await read(3+i)).find(c => !prior.has(c.id) && c.actionName === row);
    assert.ok(event.startTime >= low[0] && event.startTime <= low[1] &&
      event.endTime >= high[0] && event.endTime <= high[1] && event.startTime < event.endTime);
    assert.deepEqual(event.labels, [
      {group:'Side',name:'Inside'}, {group:row + ' ' + number,name},
    ]);
  }
  const saved = await read(4);
  assert.deepEqual(saved.filter(r => prior.has(r.id)),before);
  if (!capture) {
    await page.getByRole('button', {name:'Report',exact:true}).click();
    const report = page.getByRole('region', {name:'Paired',exact:true});
    await expect(report).toContainText('Side / Inside');
    await expect(report).toContainText('Inbound 1 / 2. Wing');
    await expect(report).toContainText('行「Inbound」 · 1件');
    await expect(report.getByRole('button',{name:'場面を再生',exact:true})).toBeEnabled();
    await page.getByRole('button', {name:'コード',exact:true}).click();
  }
  await controls.unchanged();
  console.log('PASS zone labels: timeline marker, two phases, same title with different groups by click/key', capture ? 'Capture' : at);
  return saved.filter(c => !prior.has(c.id));
}
