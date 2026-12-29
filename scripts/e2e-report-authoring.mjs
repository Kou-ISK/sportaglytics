import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'playwright/test';
import { review } from './e2e-observe-report.mjs';

// Hudl, Calculate Time & Length, first Action. No runtime special cases.
const acrossRows = [
  '$x = instances where group = "East"',
  '$y = instances where row != "Carry" and start time = 6',
  'CHART (COUNT $y, "Off row", COLOR (0,60,80), $y)',
  'CHART (COUNT $x, "Across rows", COLOR (100,0,0), $x)',
].join('\n');
const orderedRows = acrossRows
  .replace('group = "East"', 'row = 2 and start time < 8')
  .replace('row != "Carry" and start time = 6', 'row = 3');
const formula =
  '$b = length instances where row = "Building"\nSHOW TIMER ($b,0)';
const click = (page, name) =>
  page.getByRole('button', { name, exact: true }).click();
const metric = (page) =>
  page.getByRole('region', { name: 'Elapsed', exact: true });
const read = async (path) => JSON.parse(await readFile(path, 'utf8'));

export async function authorTime({ desktop, page, root, disk, saved }) {
  const before = await read(join(root, 'State copy.stcw'));
  const file = join(root, 'Building.stcw');
  await click(page, 'Report');
  const card = metric(page);
  await expect(card.locator('output')).toHaveText('0:00:06');
  const dialog = page.getByRole('dialog', { name: '集計式を編集' });
  const text = dialog.getByRole('textbox', { name: '集計スクリプト' });
  const rate = page.getByRole('region', { name: 'Conversion', exact: true });
  const palette = before.layout.buttons.find(b => b.scriptIdentifier === 'rate').scriptSource;
  const changed = palette.replace('>= 80', '>= 65').replace('< 79','< 65');
  assert.notEqual(changed, palette);
  const graph = page.getByRole('region', {name:'Pass graph',exact:true});
  const savedGraph = before.layout.buttons.find(b=>b.name==='Pass graph').scriptSource;
  const editedGraph = savedGraph.replace('From set','From scrum').replace('"Pass"', '"Reviewed" AND "Won"')
    .replace('WHERE ROW = "Carry"', 'WHERE ROW = "Carry" AND START TIME < 8');
  await click(graph, '式を編集');
  await expect(text).toHaveValue(savedGraph);
  await text.focus();
  await text.evaluate(field => {
    field.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    for (const key of [' ', 'c', 'Enter'])
      field.dispatchEvent(new KeyboardEvent('keydown', { key, isComposing: true, bubbles: true }));
    field.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
  });
  await expect(text).toHaveValue(savedGraph);
  await expect(dialog.getByRole('button', {name:'式を適用'})).toBeDisabled();
  await text.fill(editedGraph + '\nUNKNOWN');
  await click(dialog,'試算する');
  await expect(dialog.getByRole('button',{name:'式を適用'})).toBeDisabled();
  await text.fill(editedGraph);
  await click(dialog,'試算する');
  await expect(dialog.locator('output')).toHaveText(['1件','1件']);
  const view = dialog.getByRole('combobox',{name:'グラフ形式'});
  await view.selectOption('column');
  await expect(dialog.getByRole('img',{name:'縦棒グラフ'}).locator('rect')).toHaveCount(2);
  await view.selectOption('donut');
  await dialog.getByRole('combobox',{name:'表示内容'}).selectOption('both');
  await expect(dialog.getByRole('img',{name:'ドーナツグラフ'}).locator('path')).toHaveCount(2);
  await expect(dialog.locator('output')).toHaveText(['1件 · 50%','1件 · 50%']);
  await text.fill(acrossRows);
  await click(dialog,'試算する');
  await expect(dialog.locator('output')).toHaveText(['1件 · 50%','1件 · 50%']);
  await click(dialog,'式を適用');
  await desktop.evaluate(({dialog},filePath)=>{
    dialog.showSaveDialog=async()=>({canceled:false,filePath});
  },join(root,'Across.stcw'));
  await click(page,'別名保存');
  await expect.poll(async()=>(await read(join(root,'Across.stcw')).catch(()=>null))?.layout.buttons.find(b=>b.name==='Pass graph').scriptSource).toBe(acrossRows);
  await click(graph,'式を編集');
  assert.deepEqual(saved.rows.map(r=>r.name).slice(0,3), ['Scrum','Carry','Building']);
  await text.fill(orderedRows.replace('start time < 8', 'start time < 00:60:00'));
  await click(dialog, '試算する');
  await expect(dialog.getByRole('button', { name: '式を適用' })).toBeDisabled();
  const orderedClock = orderedRows.replace('start time < 8', 'start time < 00:00:08.00');
  await text.fill(orderedClock);
  await click(dialog,'試算する');
  await expect(dialog.locator('output')).toHaveText(['1件 · 50%','1件 · 50%']);
  await click(dialog,'式を適用');
  await desktop.evaluate(({dialog},filePath)=>{
    dialog.showSaveDialog=async()=>({canceled:false,filePath});
  },join(root,'Ordered.stcw'));
  await click(page,'別名保存');
  await expect.poll(async()=>(await read(join(root,'Ordered.stcw')).catch(()=>null))?.layout.buttons.find(b=>b.name==='Pass graph').scriptSource).toBe(orderedClock);
  await click(graph,'式を編集');
  await text.fill(editedGraph);
  await click(dialog,'試算する');
  await view.selectOption('donut');
  await dialog.getByRole('combobox',{name:'表示内容'}).selectOption('both');
  await click(dialog,'式を適用');
  await expect(graph).toContainText('From scrum');
  await click(rate, '式を編集');
  await expect(text).toHaveValue(palette);
  await text.click();
  await page.keyboard.press('End');
  await page.keyboard.press('Space');
  await page.keyboard.press('c');
  await expect(text).toHaveValue(/ c/);
  await text.fill(changed);
  await click(dialog,'試算する');
  await expect(dialog.locator('output')).toHaveText('67%');
  await expect(dialog.getByRole('img',{name:'集計の指定色'})).toHaveCSS('background-color','rgb(0, 153, 0)');
  await click(dialog,'式を適用');
  await expect(rate.getByRole('img',{name:'集計の指定色'})).toHaveCSS('background-color','rgb(0, 153, 0)');
  await expect.poll(disk).toEqual(saved);
  await click(card, '式を編集');
  // The two recordings made by this run need not land on an exact frame.
  // Sum disjoint cells independently of the production sweep.
  const boundaries = saved.instances.flatMap(i => [i.startTime,i.endTime]).sort((a,b)=>a-b);
  const together = boundaries.slice(1).reduce((total, end,i)=>{
    const start = boundaries[i];
    const count = saved.instances.filter(scene=>scene.startTime<=start && scene.endTime>=end).length;
    return count >= 2 ? total + end - start : total;
  },0);
  assert.ok(together>2.8 && together<3.1);
  for (const [program, expected] of [
    ['SHOW END INSTANCES', '11 秒'],
    ['$t = START INSTANCES\nSHOW DECIMAL($t,2)', '1.00'],
    ['$t = OVERLAP_LENGTH INSTANCES\nSHOW ROUND($t,1)', Math.round(together*10)/10 + ' 秒'],
    ['SHOW CEILING(LENGTH INSTANCES WHERE ROW = "Building",2)', '1 秒'],
  ]) {
    await text.fill(program);
    await click(dialog,'試算する');
    await expect(dialog.locator('output')).toHaveText(expected);
  }
  await text.fill(formula);
  await click(dialog, '試算する');
  await expect(dialog.locator('output')).toHaveText('0:00:01');
  await text.fill(formula + '\nUNKNOWN');
  await expect(dialog.locator('output')).toHaveCount(0);
  await click(dialog, '試算する');
  await expect(dialog.getByRole('button', { name: '式を適用' })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: '場面を再生' })).toHaveCount(
    0,
  );
  await click(dialog, 'キャンセル');
  await expect(card.locator('output')).toHaveText('0:00:06');
  await click(card, '式を編集');
  await text.fill(formula);
  await click(dialog, '試算する');
  await expect(dialog).toContainText('行「Building」 · 1件');
  await review(
    await desktop.firstWindow(),
    dialog.getByRole('button', { name: '場面を再生' }),
    1,
    [6, 7],
  );
  await click(dialog, '式を適用');
  await expect(card.locator('output')).toHaveText('0:00:01');
  await desktop.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
  }, file);
  await click(page, '別名保存');
  const expected = structuredClone(before.layout);
  const editedButton=expected.buttons.find(b=>b.name==='Pass graph');
  editedButton.scriptSource = editedGraph;
  editedButton.reportChartView = {style:'donut', labels:'both'};
  expected.buttons.find((b) => b.name === 'Elapsed').scriptSource = formula;
  expected.buttons.find(b => b.scriptIdentifier === 'rate').scriptSource = changed;
  await expect
    .poll(async () => (await read(file).catch(() => null))?.layout?.buttons)
    .toEqual(expected.buttons);
  assert.deepEqual((await read(file)).layout.nativeDraft, expected.nativeDraft);
  await click(graph,'式を編集');
  await click(dialog,'試算する');
  await view.selectOption('heatMap');
  await dialog.getByRole('combobox',{name:'X軸のラベルグループ'}).selectOption('Check');
  await expect(dialog.getByRole('button',{name:'式を適用'})).toBeDisabled();
  await dialog.getByRole('combobox',{name:'Y軸のラベルグループ'}).selectOption('Decision');
  await expect(dialog.getByRole('table',{name:'From phase のヒートマップ'})).toContainText('1件');
  await click(dialog,'式を適用');
  await desktop.evaluate(({dialog},filePath)=>{
    dialog.showSaveDialog=async()=>({canceled:false,filePath});
  },join(root,'Grid.stcw'));
  await click(page,'別名保存');
  await expect.poll(async()=>(await read(join(root,'Grid.stcw')).catch(()=>null))?.version).toBe(8);
  assert.deepEqual((await read(file)).layout.buttons, expected.buttons);
  assert.deepEqual(await read(join(root, 'State copy.stcw')), before);
  assert.deepEqual(await disk(), saved);
  console.log(
    'PASS formula trial: official Building timer, cancellation, invalidation, video 6..7 and Save As',
  );
}

export async function reopenTime({ desktop, openFile, root, disk, saved }) {
  const file = join(root, 'Building.stcw');
  const original = await readFile(file);
  const across = join(root, 'Across.stcw');
  const bytes = await readFile(across);
  const cross = await openFile(across);
  await click(cross, 'Report');
  const acrossGraph = cross.getByRole('region', { name: 'Pass graph', exact: true });
  await review(await desktop.firstWindow(), acrossGraph.getByRole('button', { name: 'Off row の場面を再生', exact: true }), 1, [6, 7]);
  await review(await desktop.firstWindow(), acrossGraph.getByRole('button', { name: 'Across rows の場面を再生', exact: true }), 1, [5.5, 6.5]);
  await cross.close();
  assert.deepEqual(await readFile(across), bytes);
  assert.deepEqual(await disk(), saved);
  console.log('PASS cold CHART across rows and excluded row: counts and independent clips, unchanged files');
  {
  const across = join(root, 'Ordered.stcw');
  const bytes = await readFile(across);
  const cross = await openFile(across);
  await click(cross, 'Report');
  const acrossGraph = cross.getByRole('region', { name: 'Pass graph', exact: true });
  await review(await desktop.firstWindow(), acrossGraph.getByRole('button', { name: 'Off row の場面を再生', exact: true }), 1, [6, 7]);
  await review(await desktop.firstWindow(), acrossGraph.getByRole('button', { name: 'Across rows の場面を再生', exact: true }), 1, [5.5, 6.5]);
  await cross.close();
  assert.deepEqual(await readFile(across), bytes);
  assert.deepEqual(await disk(), saved);
  console.log('PASS cold CHART by saved row order: counts and independent clips, unchanged files');
  }
  let heat = await openFile(join(root,'Grid.stcw'));
  await click(heat,'Report');
  let grid = heat.getByRole('region',{name:'Pass graph',exact:true});
  await review(await desktop.firstWindow(),grid.getByRole('button',{name:'From phase · Pass / Won · 1件を再生'}),1,[5.5,6.5]);
  await click(grid,'式を編集');
  let trial=heat.getByRole('dialog',{name:'集計式を編集'});
  await click(trial,'試算する');
  let style=trial.getByRole('combobox',{name:'グラフ形式'});
  await trial.getByRole('combobox',{name:'X軸のラベルグループ'}).selectOption('East');
  await trial.getByRole('combobox',{name:'Y軸のラベルグループ'}).selectOption('North');
  await trial.getByRole('combobox',{name:'座標の原点'}).selectOption('bottomLeft');
  await expect(trial.getByRole('button',{name:'式を適用'})).toBeDisabled();
  for(const [name,v] of [['X上限','100'],['Y上限','68'],['列数','2'],['行数','2']])
    await trial.getByRole('spinbutton',{name,exact:true}).fill(v);
  await click(trial,'式を適用');
  const spatial=join(root,'CoordinateGrid.stcw');
  await desktop.evaluate(({dialog},filePath)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath})},spatial);
  await click(heat,'別名保存');
  await expect.poll(async()=>(await read(spatial).catch(()=>null))?.layout.buttons.find(b=>b.name==='Pass graph').reportChartView.grid)
    .toEqual({xMax:100,yMax:68,columns:2,rows:2,origin:'bottomLeft'});
  await heat.close();
  const mapped=await openFile(spatial);
  await click(mapped,'Report');
  const table=mapped.getByRole('table',{name:'From phase のヒートマップ'});
  await expect(table.getByRole('row').nth(1)).toContainText('[34, 68]');
  await review(await desktop.firstWindow(),table.getByRole('button',{name:'From phase · [50, 100] / [34, 68] · 1件を再生'}),1,[5.5,6.5]);
  await mapped.close();
  console.log('PASS spatial heat map edit, save, reopen, exact boundary and scene');
  heat=await openFile(join(root,'Grid.stcw'));
  await click(heat,'Report');
  grid=heat.getByRole('region',{name:'Pass graph',exact:true});
  await click(grid,'式を編集');
  trial=heat.getByRole('dialog',{name:'集計式を編集'});
  await click(trial,'試算する');
  style=trial.getByRole('combobox',{name:'グラフ形式'});
  await style.selectOption('stackedBar');
  await trial.getByRole('textbox',{name:'X軸名'}).fill('Plays');
  await trial.getByRole('textbox',{name:'Y軸名'}).fill('Quality');
  await trial.getByRole('combobox',{name:'棒を分けるラベルグループ'}).selectOption('Check');
  await expect(trial.getByRole('img',{name:'積み上げ横棒グラフ'})).toBeVisible();
  await style.selectOption('stackedColumn');
  await click(trial,'式を適用');
  const category=grid.getByRole('group',{name:'Check · Pass'});
  await expect(category).toContainText('X · Plays');
  await expect(category).toContainText('Y · Quality');
  await review(await desktop.firstWindow(),category.getByRole('img',{name:'積み上げ縦棒グラフ'}).locator('rect').last(),1,[5.5,6.5]);
  await click(heat,'保存');
  await expect.poll(async()=>(await read(join(root,'Grid.stcw'))).layout.buttons.find(b=>b.name==='Pass graph').reportChartView)
    .toEqual({style:'stackedColumn',labels:'both',xAxis:'Plays',yAxis:'Quality',categoryGroup:'Check'});
  await heat.close();
  console.log('PASS heat map cold reload, cell and stacked category playback, both axes saved');
  const page = await openFile(file);
  await click(page, 'コード');
  const rate = page.locator('[data-code-window-button="' + JSON.parse(original.toString('utf8')).layout.buttons.find(b=>b.scriptIdentifier==='rate').id + '"]');
  await expect(rate.locator('output')).toHaveText('67%');
  await expect(rate).toHaveCSS('background-color','rgb(0, 153, 0)');
  console.log('PASS edited count color after cold reopen: 67% using saved 65 threshold');
  await click(page, 'Report');
  const graph = page.getByRole('region',{name:'Pass graph',exact:true});
  await expect(graph).toContainText('From scrum');
  await expect(graph.locator('output')).toHaveText(['1件 · 50%','1件 · 50%']);
  const arcs = graph.getByRole('img',{name:'ドーナツグラフ'}).locator('path');
  await expect(arcs).toHaveCount(2);
  // Right semicircle, away from the hole and the join.
  await review(await desktop.firstWindow(), {
    click:async()=>{
      await arcs.first().scrollIntoViewIfNeeded();
      const bounds=await arcs.first().boundingBox();
      assert.ok(bounds);
      await arcs.first().click({position:{x:bounds.width*0.75,y:bounds.height/2}});
    }
  },1,[7,9]);
  await review(await desktop.firstWindow(),graph.getByRole('button',{name:'From phase の場面を再生',exact:true}),1,[5.5,6.5]);
  console.log('PASS edited CHART cold reload: saved donut, two evidence routes, label AND and time boundary');
  const card = metric(page);
  await expect(card.locator('output')).toHaveText('0:00:01');
  await click(card, '式を編集');
  const dialog = page.getByRole('dialog', { name: '集計式を編集' });
  await expect(
    dialog.getByRole('textbox', { name: '集計スクリプト' }),
  ).toHaveValue(formula);
  await click(dialog, 'キャンセル');
  await card.locator('summary').click();
  await review(
    await desktop.firstWindow(),
    card.getByRole('button', { name: '場面を再生' }),
    1,
    [6, 7],
  );
  await page.close();
  assert.deepEqual(await readFile(file), original);
  assert.deepEqual(await disk(), saved);
  console.log(
    'PASS cold formula: exact text, timer, video and unchanged match',
  );
}
