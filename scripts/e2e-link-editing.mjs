import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'playwright/test';
import { focusShortcutWindow } from './e2e-code-window-package-focus.mjs';
import { primaryModifier } from './e2e-platform.mjs';

async function enterNote(page, phase, row, text) {
  const dialog = page.getByRole('dialog', {
    name: '記録' + phase + '時のメモ',
  });
  await expect(dialog.getByText(row, { exact: true })).toBeVisible();
  const field = dialog.getByRole('textbox');
  await field.fill(text);
  await field.press('Enter');
  await dialog.waitFor({ state: 'detached' });
}

// Local authoring. No archived link number participates in this test.
export async function linkEditing({
  desktop,
  root,
  openFile,
  timeline,
  until,
  disk,
  cold = false,
}) {
  const source = join(root, 'Unlinked.stcw');
  const file = join(root, 'Linked.stcw');
  const buttons = [
    { id: 'origin', name: 'Trigger', hotkey: 'k' },
    {
      id: 'receiver',
      name: 'Receiver',
      hotkey: 'h',
      leadTimeSeconds: 1,
      lagTimeSeconds: 1,
      scriptIdentifier: 'R',
    },
    { id: 'end', name: 'Finish', hotkey: 'u' },
    { id: 'other', name: 'Next' },
    {
      id: 'note',
      type: 'label',
      name: 'Phase',
      hotkey: 'g',
      labelValue: 'Old',
      scriptSource:
        'IF (BUTTON #"R" STATE = 1, RENAME "In play", RENAME "Idle")',
    },
  ].map((b, i) => ({
    type: 'action',
    x: 20 + (i % 2) * 180,
    y: 15 + Math.floor(i / 2) * 68,
    width: 150,
    height: 48,
    ...b,
  }));
  const original = JSON.stringify({
    version: 3,
    layout: {
      id: 'editable',
      name: 'Editable',
      canvasWidth: 420,
      canvasHeight: 250,
      buttons,
    },
  });
  if (!cold) await writeFile(source, original);
  const annotated = join(root, 'Annotated.stcw');
  if (cold) {
    const legacy = await openFile(file);
    await expect(
      legacy.locator('[data-code-window-button="origin"]'),
    ).toContainText('Trigger');
    await legacy.close();
  }
  const page = await openFile(cold ? annotated : source);
  const button = (id) => page.locator('[data-code-window-button="' + id + '"]');
  const click = (name) =>
    page.getByRole('button', { name, exact: true }).click();
  if (!cold) {
    // The file menu was invoked in the main window. Select the actual
    // editing window once, before the first edit, not during a focus check.
    await focusShortcutWindow(desktop, page, until);
    await click('編集');
    await button('origin').waitFor();
    const drag = async (from, to, mod, cancel = false) => {
      await button(from).hover();
      await page.keyboard.down('Control');
      if (mod) await page.keyboard.down(mod);
      await page.mouse.down();
      await button(to).hover();
      if (cancel) await page.keyboard.press('Escape');
      await page.mouse.up();
      if (mod) await page.keyboard.up(mod);
      await page.keyboard.up('Control');
    };
    await drag('origin', 'other', 'Alt', true);
    await drag('origin', 'receiver', 'Alt');
    await drag('end', 'receiver', 'Shift');
    await drag('end', 'other');
    const paths = page.locator('svg g line[stroke="transparent"]');
    await expect(paths).toHaveCount(3);
    await page.keyboard.press(primaryModifier + '+z');
    await expect(paths).toHaveCount(2);
    await page.keyboard.press(primaryModifier + '+Shift+z');
    await expect(paths).toHaveCount(3);
    // Use the actual Inspector and search. Remove the drag-created start,
    // recreate it as a stop, then change it to an independent start.
    await button('origin').dblclick();
    const inspector = page.getByRole('dialog', { name: 'ボタン Inspector' });
    const expand = () =>
      inspector.locator('summary').filter({ hasText: 'リンク設定' }).click();
    await expand();
    await inspector.getByRole('button', { name: '解除', exact: true }).click();
    await expect(paths).toHaveCount(2);
    // A MUI Select commits its value before the portal releases pointer
    // events. Do not send the next input to the disappearing menu.
    const select = async (combo, option) => {
      await combo.click();
      const menu = page.getByRole('listbox', { includeHidden: true });
      await menu.getByRole('option', { name: option, exact: true }).click();
      await menu.waitFor({ state: 'detached' });
      await expect(combo).toHaveAttribute('aria-expanded', 'false');
      await expect(combo).toHaveText(option);
    };
    const choose = (name, option) => select(
      inspector.getByRole('combobox', { name: new RegExp('^' + name + '(?: |$)') }),
      option,
    );
    const closeInspector = async (phase) => {
      // Observe the real keyboard owner. Never force focus or repeat Escape.
      let state = 'missing';
      try {
        await expect.poll(async () => {
          state = await inspector.evaluate((el) => {
            const doc = el.ownerDocument;
            if (!doc.hasFocus()) return 'background';
            if (doc.activeElement === el.parentElement) return 'wrapper';
            if (doc.activeElement === doc.body) return 'body';
            return el.contains(doc.activeElement) ? 'inside' : 'outside';
          });
          return state;
        }, { message: 'Inspector regained keyboard focus after ' + phase }).toBe('inside');
      } catch (cause) {
        // Distinct call sites for the release log's line-only diagnostic.
        // Never print a window name, input value or renderer exception.
        if (state === 'background') throw new Error('Background document', { cause });
        if (state === 'wrapper') throw new Error('Dialog wrapper', { cause });
        if (state === 'body') throw new Error('Body focus', { cause });
        if (state === 'outside') throw new Error('Another control', { cause });
        throw cause;
      }
      await page.keyboard.press('Escape');
      await inspector.waitFor({ state: 'detached' });
    };
    await choose('リンク先コード', '2 番・Receiver #R');
    await choose('追加する動作', '停止');
    await inspector.getByRole('button', { name: '追加', exact: true }).click();
    await choose('動作・2 番', '起動');
    await inspector.getByText('起動・Trigger → Receiver（2 番へ）').waitFor();
    await closeInspector('link change');
    await click('リンク表示・すべて（選択分に切替）');
    await expect(paths).toHaveCount(1);
    await click('リンク表示・選択分（非表示に切替）');
    await expect(paths).toHaveCount(0);
    await click('リンク表示・なし（すべてに切替）');
    await expect(paths).toHaveCount(3);
    await click('ボタンを検索・置換');
    const find = page.getByRole('dialog', { name: 'ボタンを検索・置換' });
    await select(find.getByRole('combobox', { name: '検索対象' }), 'リンクと状態参照');
    await find.getByLabel('検索する文字').fill('起動・Trigger');
    await find.getByRole('button', { name: '参照を開く・Receiver #R' }).click();
    await expand();
    await inspector.getByText('起動・Trigger → Receiver（1 番へ）').waitFor();
    await closeInspector('reference lookup');
    const palette = join(root, 'Paint.CWcode2SC');
    const bytes = Buffer.from(
      await readFile(
        new URL(
          '../electron/src/sportscodeWindow/state-text.synthetic.b64',
          import.meta.url,
        ),
        'utf8',
      ),
      'base64',
    );
    await writeFile(palette, bytes);
    await desktop.evaluate(({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [file],
      });
    }, palette);
    await button('origin').dblclick();
    await inspector
      .getByRole('button', { name: 'Sportscode の配色を選ぶ…' })
      .click();
    const colors = inspector.getByRole('combobox', { name: '配色の見本' });
    const option = colors.locator('option').filter({ hasText: '#009900' });
    await expect(option).toHaveCount(1);
    await colors.selectOption(await option.getAttribute('value'));
    await inspector
      .getByRole('checkbox', { name: '幅と高さも合わせる' })
      .check();
    await inspector
      .getByRole('button', { name: '選択した1個に配色を適用' })
      .click();
    await inspector.waitFor({ state: 'detached' });
    await expect(button('origin')).toHaveCSS('width', '40px');
    await page.getByRole('button', { name: '編集', exact: true }).focus();
    await page.keyboard.press(primaryModifier + '+z');
    await expect(button('origin')).toHaveCSS('width', '150px');
    await page.keyboard.press(primaryModifier + '+Shift+z');
    await expect(button('origin')).toHaveCSS('width', '40px');
    assert.deepEqual(await readFile(palette), bytes);
    console.log(
      'PASS native palette chooser, size and Undo/Redo, source preserved',
    );
    await desktop.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    }, file);
    await click('別名保存');
    await expect
      .poll(
        async () =>
          JSON.parse(await readFile(file, 'utf8').catch(() => '{}')).version,
      )
      .toBe(7);
    for (const [id, phase] of [
      ['origin', '開始'],
      ['receiver', '終了'],
    ]) {
      await button(id).hover();
      const hit = await button(id).evaluate((el) => {
        const r = el.getBoundingClientRect();
        return !!el
          .querySelector('button')
          ?.contains(
            document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
          );
      });
      assert.equal(hit, false, 'center of ' + id + ' must open its Inspector');
      await button(id).dblclick();
      await expect(button(id)).toHaveCount(1);
      await expect(inspector).toBeVisible();
      const choice = '記録' + phase + '時';
      await choose('自動メモ入力', choice);
      await closeInspector(phase);
    }
    await desktop.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    }, annotated);
    await click('別名保存');
    await expect
      .poll(
        async () =>
          JSON.parse(await readFile(annotated, 'utf8').catch(() => '{}'))
            .version,
      )
      .toBe(9);
  }
  const before = await readFile(file, 'utf8');
  const annotatedBefore = await readFile(annotated, 'utf8');
  const { layout } = JSON.parse(annotatedBefore);
  assert.deepEqual(
    layout.buttons.slice(0, 2).map((b) => b.notePrompt),
    ['activation', 'deactivation'],
  );
  assert.equal(JSON.parse(before).version, 7);
  assert.deepEqual(layout.buttons[0], {
    ...buttons[0],
    notePrompt: 'activation',
    color: '#009900',
    width: 40,
    height: 24,
  });
  assert.deepEqual(layout.buttonLinks, JSON.parse(before).layout.buttonLinks);
  assert.deepEqual(
    layout.buttons.map((b) => [b.id, b.x, b.y]),
    buttons.map((b) => [b.id, b.x, b.y]),
  );
  assert.deepEqual(
    layout.buttonLinks.map((l) => [l.type, l.fromButtonId, l.toButtonId]),
    [
      ['deactivate', 'end', 'receiver'],
      ['exclusive', 'end', 'other'],
      ['start', 'origin', 'receiver'],
    ],
  );
  if (cold) {
    const baseline = (await disk()).instances;
    const video = (await desktop.firstWindow()).locator('#video_0_html5_api');
    const seek = async (t) => {
      await timeline.evaluate(
        (time) =>
          window.electronAPI.timelineWindow.sendCommand({ type: 'seek', time }),
        t,
      );
      await until(
        () =>
          video.evaluate(
            (v, t) =>
              v.paused && !v.seeking && Math.abs(v.currentTime - t) < 0.04,
            t,
          ),
        'paused at ' + t,
      );
    };
    const on = (id) =>
      expect(button(id)).toHaveAttribute('data-code-window-recording', 'true');
    await click('コード');
    await expect(button('note')).toContainText('Idle');
    await seek(3);
    await focusShortcutWindow(desktop, timeline, until);
    await timeline.keyboard.press('k');
    await on('origin');
    await on('receiver');
    await focusShortcutWindow(desktop, page, until);
    await enterNote(page, '開始', 'Trigger', 'start memo');
    await expect(button('note')).toContainText('In play');
    await seek(4);
    await button('origin').click();
    await expect(button('origin')).not.toHaveAttribute(
      'data-code-window-recording',
      'true',
    );
    await on('receiver');
    await focusShortcutWindow(desktop, page, until);
    await page.keyboard.press('g');
    await seek(6);
    await button('end').click();
    await on('end');
    await enterNote(page, '終了', 'Receiver', 'linked memo');
    await expect(button('note')).toContainText('Idle');
    await seek(8);
    await button('other').click();
    await on('other');
    await expect(button('end')).not.toHaveAttribute(
      'data-code-window-recording',
      'true',
    );
    await seek(9);
    await button('other').click();
    await expect
      .poll(async () => (await disk()).instances.length)
      .toBe(baseline.length + 4);
    const saved = (await disk()).instances;
    assert.deepEqual(saved.slice(0, -4), baseline);
    for (const [i, [name, start, end]] of [
      ['Trigger', 3, 4],
      ['Receiver', 2, 7],
      ['Finish', 6, 8],
      ['Next', 8, 9],
    ].entries()) {
      const row = saved[baseline.length + i];
      assert.equal(row.actionName, name);
      assert.equal(row.memo ?? '', ['start memo', 'linked memo', '', ''][i]);
      assert.ok(
        Math.abs(row.startTime - start) < 0.05 &&
          Math.abs(row.endTime - end) < 0.05,
      );
      assert.deepEqual(
        row.labels ?? [],
        i === 1 ? [{ group: 'Phase', name: 'In play' }] : [],
      );
    }
    console.log(
      'PASS STCW gesture links: v7 → cold v9 notes, key start, independent stop, state label, lead/lag, exclusion',
    );
  }
  await page.close();
  assert.equal(await readFile(source, 'utf8'), original);
  assert.equal(await readFile(file, 'utf8'), before);
  assert.equal(await readFile(annotated, 'utf8'), annotatedBefore);
}

// Keep the review frame paused. Re-open the same saved local file for a
// Capture pass, using the opposite input for each transition.
export async function clockLinks({
  desktop,
  root,
  openFile,
  readTimeline,
  until,
  seekReview,
  clockButton,
  capture,
  timeline,
}) {
  const file = join(root, 'Clock routes.stcw');
  const buttons = [
    { id: 'a', name: 'Clock origin', notePrompt: 'activation', hotkey: 'u' },
    {
      id: 'b',
      name: 'Clock receiver',
      notePrompt: 'deactivation',
      scriptIdentifier: 'Receiver',
      leadTimeSeconds: 1,
      lagTimeSeconds: 1,
    },
    { id: 'c', name: 'Clock stop', hotkey: 'k' },
    {
      id: 'l',
      name: 'Zone',
      type: 'label',
      hotkey: 'g',
      labelValue: 'Stale',
      scriptSource:
        'IF (BUTTON #"Receiver" STATE = 1, RENAME "Live", RENAME "Idle")',
    },
  ].map((b, i) => ({
    type: 'action',
    x: 15,
    y: 12 + i * 55,
    width: 180,
    height: 40,
    ...b,
  }));
  const bytes = JSON.stringify({
    version: 9,
    layout: {
      id: 'links',
      name: 'Routes',
      canvasWidth: 300,
      canvasHeight: 240,
      buttons,
      buttonLinks: [
        { id: 'one', type: 'start', fromButtonId: 'a', toButtonId: 'b' },
        { id: 'two', type: 'deactivate', fromButtonId: 'c', toButtonId: 'b' },
      ],
    },
  });
  await writeFile(file, bytes);
  const results = [];
  for (const live of [false, true]) {
    const previous = (await readTimeline()).instances;
    const page = await openFile(file);
    const selector = clockButton(page);
    await expect(selector).toHaveAttribute('aria-pressed', 'false');
    if (live) {
      await selector.click();
      await expect(selector).toHaveAttribute('aria-pressed', 'true');
    }
    const frozen = await timeline.evaluate(
      () => globalThis.nativeClock.currentTime,
    );
    const button = (id) =>
      page.locator('[data-code-window-button="' + id + '"]');
    let last = (await capture()).elapsedSeconds;
    const fire = async (id, key, on, t) => {
      if (live)
        await until(
          async () => (await capture()).elapsedSeconds >= last + 0.55,
          'next Capture sample',
        );
      else await seekReview(t);
      const before = live ? (await capture()).elapsedSeconds - 0.5 : t - 0.05;
      if (key) {
        await focusShortcutWindow(desktop, page, until);
        await page.keyboard.press(key);
      } else await button(id).click();
      await until(
        () =>
          button(id).evaluate(
            (node, x) => (node.dataset.codeWindowRecording === 'true') === x,
            on,
          ),
        'clock ' + id + ' ' + on,
      );
      last = (await capture()).elapsedSeconds;
      return [before, live ? last + 0.1 : t + 0.05];
    };
    await expect(button('l')).toContainText('Idle');
    const opened = await fire('a', live ? 'u' : null, true, 3);
    const notes = live
      ? ['live open', 'live close', '']
      : ['review open', 'review close', ''];
    await enterNote(page, '開始', 'Clock origin', notes[0]);
    await expect(button('l')).toContainText('Live');
    const closed = await fire('a', live ? null : 'u', false, 4);
    await expect(button('b')).toHaveAttribute(
      'data-code-window-recording',
      'true',
    );
    if (live) await button('l').click();
    else {
      await focusShortcutWindow(desktop, page, until);
      await page.keyboard.press('g');
    }
    const stop = await fire('c', live ? 'k' : null, true, 6);
    await enterNote(page, '終了', 'Clock receiver', notes[1]);
    await expect(button('l')).toContainText('Idle');
    const end = await fire('c', live ? null : 'k', false, 8);
    await until(
      async () =>
        (await readTimeline())?.instances.length === previous.length + 3,
      'three clock intervals',
    );
    const rows = (await readTimeline()).instances;
    const fresh = rows.slice(-3);
    assert.deepEqual(rows.slice(0, -3), previous);
    for (const [i, [lo, hi]] of [
      [opened, closed],
      [opened, stop],
      [stop, end],
    ].entries()) {
      const row = fresh[i];
      assert.equal(row.memo ?? '', notes[i]);
      assert.equal(row.actionName, buttons[i].name);
      const adjustment = i === 1 ? 1 : 0;
      assert.ok(
        row.startTime + adjustment >= lo[0] &&
          row.startTime + adjustment <= lo[1],
      );
      assert.ok(
        row.endTime - adjustment >= hi[0] && row.endTime - adjustment <= hi[1],
      );
      assert.deepEqual(
        row.labels ?? [],
        adjustment ? [{ group: 'Zone', name: 'Live' }] : [],
      );
    }
    assert.ok(Math.abs(fresh[0].startTime - fresh[1].startTime - 1) < 0.001);
    assert.ok(Math.abs(fresh[1].endTime - fresh[2].startTime - 1) < 0.001);
    results.push(...fresh);
    if (live) {
      assert.equal(
        await timeline.evaluate(() => globalThis.nativeClock.currentTime),
        frozen,
      );
      await selector.click();
      await expect(selector).toHaveAttribute('aria-pressed', 'false');
    }
    await page.close();
    assert.equal(await readFile(file, 'utf8'), bytes);
    console.log(
      'PASS STCW v9 automatic notes, links, state, label and complementary key/click',
      live ? 'Capture' : 'review',
    );
  }
  return results;
}

// Inspector → Save As → cold open. No native raw kind is used as a link.
export async function orderedLabels({desktop, root, openFile, timeline, until, disk, cold = false}) {
  const input = join(root, 'Handoff.stcw');
  const output = join(root, 'Handoff saved.stcw');
  const buttons = [
    {id:'left',name:'Previous'},
    {id:'right',name:'Visitor',hotkey:'k',scriptIdentifier:'destination'},
    {id:'target',type:'label',name:'To',labelValue:'Old',scriptSource:'RENAME #"destination"'},
    {id:'mark',type:'label',name:'Phase',labelValue:'Received'},
  ].map((button,i)=>({type:'action',x:20,y:12+i*56,width:140,height:40,...button}));
  const bytes = JSON.stringify({version:3,layout:{id:'handoff',name:'Handoff',canvasWidth:350,canvasHeight:260,buttons,
    buttonLinks:[{id:'pair',type:'exclusive',fromButtonId:'left',toButtonId:'right'}]}});
  if(!cold) await writeFile(input,bytes);
  const page = await openFile(cold ? output : input);
  const button = id=>page.locator('[data-code-window-button="'+id+'"]');
  const click = name=>page.getByRole('button',{name,exact:true}).click();
  if (!cold) {
    // The file menu was invoked in the main window. Select the actual
    // editing window once, before the first edit, not during a focus check.
    await focusShortcutWindow(desktop, page, until);
    await click('編集');
    await button('right').dblclick();
    const inspector = page.getByRole('dialog',{name:'ボタン Inspector'});
    await inspector.locator('summary').filter({hasText:'リンク設定'}).click();
    const choose = async (name,option)=>{
      await inspector.getByRole('combobox',{name}).click();
      await page.getByRole('option',{name:option,exact:true}).click();
      await page.getByRole('listbox',{includeHidden:true}).waitFor({state:'detached'});
    };
    for (const [label,effect] of [['3 番・To / Old','終了する区間にラベルを付ける'],['4 番・Phase / Received','開始する区間にラベルを付ける']]) {
      await choose(/^リンク先コード/,label);
      await choose(/^追加する動作/,effect);
      await inspector.getByRole('button',{name:'追加',exact:true}).click();
      await expect(inspector.getByRole('button',{name:new RegExp('^'+effect+'・')})).toHaveCount(1);
    }
    await expect(inspector.locator('summary').filter({hasText:'リンク設定'})).toBeFocused();
    await page.keyboard.press('Escape');
    await inspector.waitFor({state:'detached'});
    await desktop.evaluate(({dialog},filePath)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath});},output);
    await click('別名保存');
    await expect.poll(async()=>JSON.parse(await readFile(output,'utf8').catch(()=>'{}')).version).toBe(10);
  } else {
    const saved = await readFile(output,'utf8');
    const baseline = (await disk()).instances;
    const video = (await desktop.firstWindow()).locator('#video_0_html5_api');
    const seek = async t=>{
      await timeline.evaluate(time=>window.electronAPI.timelineWindow.sendCommand({type:'seek',time}),t);
      await until(()=>video.evaluate((v,time)=>v.paused&&!v.seeking&&Math.abs(v.currentTime-time)<0.04,t),'paused '+t);
    };
    await click('コード');
    await seek(2);
    await button('left').click();
    await expect(button('left')).toHaveAttribute('data-code-window-recording','true');
    await seek(5);
    await focusShortcutWindow(desktop,timeline,until);
    await timeline.keyboard.press('k');
    await expect(button('right')).toHaveAttribute('data-code-window-recording','true');
    await seek(8);
    await button('right').click();
    await expect.poll(async()=>(await disk()).instances.length).toBe(baseline.length+2);
    const rows=(await disk()).instances;
    assert.deepEqual(rows.slice(0,-2),baseline);
    for(const [row,action,from,to,group,name] of [[rows.at(-2),'Previous',2,5,'To','Visitor'],[rows.at(-1),'Visitor',5,8,'Phase','Received']]){
      assert.equal(row.actionName,action);
      assert.ok(Math.abs(row.startTime-from)<0.05 && Math.abs(row.endTime-to)<0.05);
      assert.deepEqual(row.labels,[{group,name}]);
    }
    assert.equal(await readFile(output,'utf8'),saved);
    console.log('PASS ordered labels: Inspector, v10 cold open, timeline shortcut, click and both intervals');
  }
  await page.close();
  assert.equal(await readFile(input,'utf8'),bytes);
}

// A user-authored window, without any archive header or privileged metadata.
export async function authoredScripts({desktop, root, openFile, timeline, until, disk, cold = false}) {
  const input = join(root,'Local programs.stcw');
  const output = join(root,'Local programs saved.stcw');
  const buttons = [
    {id:'start',name:'Break',hotkey:'k'},
    {id:'follow',name:'Support'},
    {id:'writer',name:'Signal',hotkey:'j'},
    {id:'finish',name:'Boundary'},
  ].map((b,i)=>({type:'action',x:12,y:12+i*54,width:180,height:40,...b}));
  const bytes = JSON.stringify({version:3,layout:{id:'local',name:'Local programs',canvasWidth:360,canvasHeight:264,buttons}});
  if (!cold) await writeFile(input,bytes);
  const page = await openFile(cold ? output : input);
  const button = id=>page.locator('[data-code-window-button="'+id+'"]');
  const mode = name=>page.getByRole('button',{name,exact:true}).click();
  const programs = [
    '',
    'IF (BUTTON #"start" STATE=1, PUSH BUTTON DOWN)\nIF (BUTTON #"finish" STATE=1, PUSH BUTTON UP)',
    '$v="Left"\nIF (BUTTON #"writer" STATE=1 AND BUTTON #"follow" STATE=1, ADD LABEL "Wing":$v WITH ID "side")',
    '',
  ];
  if (!cold) {
    await mode('編集');
    for (const i of [0,3,1,2]) {
      await button(buttons[i].id).dblclick();
      const inspector = page.getByRole('dialog',{name:'ボタン Inspector'});
      await inspector.getByRole('tab',{name:/Script/}).click();
      await inspector.getByRole('textbox',{name:'ボタンID',exact:true}).fill(buttons[i].id);
      if (programs[i]) await inspector.getByRole('textbox',{name:'スクリプト',exact:true}).fill(programs[i]);
      if (i===1) await expect(inspector.getByText(/このボタンが連動/)).toBeVisible();
      if (i===2) await expect(inspector.getByText(/開始時のラベル条件/)).toBeVisible();
      await page.keyboard.press('Escape');
      await inspector.waitFor({state:'detached'});
    }
    await desktop.evaluate(({dialog},filePath)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath});},output);
    await mode('別名保存');
    await expect.poll(async()=>JSON.parse(await readFile(output,'utf8').catch(()=>'{}')).layout?.buttons.map(b=>b.scriptSource??'')).toEqual(programs);
  } else {
    const saved = await readFile(output,'utf8');
    const before = (await disk()).instances;
    const video = (await desktop.firstWindow()).locator('#video_0_html5_api');
    const seek = async time=>{
      await timeline.evaluate(t=>window.electronAPI.timelineWindow.sendCommand({type:'seek',time:t}),time);
      await until(()=>video.evaluate((v,t)=>v.paused&&!v.seeking&&Math.abs(v.currentTime-t)<0.04,time),'program clock '+time);
    };
    const key = async value=>{
      await focusShortcutWindow(desktop,timeline,until);
      await timeline.keyboard.press(value);
    };
    const active = id=>expect(button(id)).toHaveAttribute('data-code-window-recording','true');
    await mode('コード');
    await seek(1);
    await key('k');
    await active('start');
    await active('follow');
    await seek(2);
    await key('j');
    await active('writer');
    await seek(3);
    await button('writer').click();
    await button('start').click();
    await seek(5);
    await button('finish').click();
    await active('finish');
    await seek(7);
    await button('finish').click();
    await expect.poll(async()=>(await disk()).instances.length).toBe(before.length+4);
    const rows = (await disk()).instances;
    assert.deepEqual(rows.slice(0,before.length),before);
    for (const [name,from,to] of [['Break',1,3],['Signal',2,3],['Support',1,5],['Boundary',5,7]]) {
      const found = rows.slice(before.length).filter(r=>r.actionName===name);
      assert.equal(found.length,1,name);
      assert.ok(Math.abs(found[0].startTime-from)<0.05 && Math.abs(found[0].endTime-to)<0.05,name);
      assert.deepEqual((found[0].labels??[]).map(l=>[l.group,l.name]),name==='Boundary'?[]:[['Wing','Left']]);
    }
    assert.equal(await readFile(output,'utf8'),saved);
    console.log('PASS authored Script inspector, restart, PUSH DOWN/UP, ADD LABEL, key/click and four saved intervals');
  }
  await page.close();
  assert.equal(await readFile(input,'utf8'),bytes);
}
