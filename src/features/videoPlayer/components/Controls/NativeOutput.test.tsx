// @vitest-environment jsdom
import React from 'react';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { makeNativeDraft } from '../../../../../electron/src/sportscodeWindow/nativeDraft';
import { collectInstanceCounts, matchesCount } from './domain/instanceCounts';
import { CustomCodeLayout } from './CustomCodeLayout';
import {bindDirect,presentDirect} from './domain/nativeLinks/direct';
import {readFamily} from '../../../../../electron/src/sportscodeWindow/recordingProfile';
import { resolveRecordingLayout } from './domain/nativeRecordingEdges';
import { scalarPreviews, percentagePreviews } from './domain/reportMetrics';

afterEach(cleanup);

it('paints the actual native percentage cells, resets stale colors and grants no presses', () => {
  const dir = mkdtempSync(join(tmpdir(), 'display-test-'));
  try {
    execFileSync(process.platform === 'win32' ? 'python' : 'python3', [
      '-B', 'scripts/tests/synthetic-links.py', dir,
    ]);
    const { layout } = makeNativeDraft(readFileSync(join(dir, 'displays')), 'Test');
    const id = (key: string) => layout.buttons.find(b => b.scriptIdentifier === key)!.id;
    const first = layout.buttons.find(b => b.id === id('cell59'))!;
    first.nativeOrigin!.appearance = { fill: { r: 0, g: 1, b: 0, a: 1 } };
    const press = vi.fn();
    const projected = resolveRecordingLayout(layout);
    const draw = (times: number[]) => {
      const rows = times.map((endTime, i) => ({
        id: String(i), actionName: i ? 'Second' : 'First',
        startTime: 0, endTime, labels: [], memo: '',
      }));
      const previews = [...percentagePreviews(projected, rows), ...scalarPreviews(projected, rows)];
      for (const preview of previews)
        if (preview.outputColor) expect(preview.outputColor).toMatch(/^#[a-f0-9]{6}$/);
      return <CustomCodeLayout layout={layout} instanceCounts={previews}
        teamContext={{ team1Name: '', team2Name: '' }} activeButtonIds={[]}
        activeLabelButtons={{}} isRecording={false} selectedTimelineLabels={[]}
        layoutContainerRef={React.createRef<HTMLDivElement>()} onButtonClick={press} />;
    };
    const { container, rerender } = render(draw([6, 4]));
    const cell = (key: string) => container.querySelector<HTMLElement>(
      '[data-code-window-button="' + id(key) + '"]',
    )!;
    const color = (key: string) => getComputedStyle(cell(key)).backgroundColor;
    expect(cell('seconds').querySelector('output')?.textContent).toBe('6.00');
    fireEvent.click(cell('seconds'));
    expect(color('cell59')).toBe('rgb(255, 0, 0)');
    expect(color('cell61')).toBe('rgb(0, 0, 255)');
    fireEvent.click(cell('cell59'));
    expect(press).not.toHaveBeenCalled();
    rerender(draw([4, 6]));
    expect(cell('seconds').querySelector('output')?.textContent).toBe('4.00');
    expect(color('cell59')).toBe('rgb(0, 0, 255)');
    rerender(draw([]));
    expect(color('cell59')).toBe('rgb(0, 255, 0)');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('opens only the paired event selection from Code and keeps Label and opaque surfaces inert', () => {
  const dir = mkdtempSync(join(tmpdir(), 'archive-preview-'));
  try {
    execFileSync(process.platform === 'win32' ? 'python' : 'python3', [
      '-B', 'scripts/tests/synthetic-links.py', dir,
    ]);
    const { layout } = makeNativeDraft(readFileSync(join(dir, 'preview')), 'Test');
    const entry = layout.buttons.find(b => b.scriptIdentifier === 'paired')!;
    const grid = layout.buttons.find(b => b.scriptIdentifier === 'bounds')!;
    const teamContext = { team1Name: '', team2Name: '' };
    const create = (actionName: string, ...pairs: string[][]) => ({
      actionName, labels: pairs.map(([group, name]) => ({ group, name })),
    });
    const rows = [
      create('Score', ['Origin','Cross'], ['Period','Early'], ['Origin','Cross']),
      create('Score', ['Origin','Other'], ['Other','Cross'], ['Period','Early']),
      create('Score', ['Origin','Cross'], ['Period','Late']),
      create('Attempt', ['Origin','Cross'], ['Period','Early']),
    ];
    const press = vi.fn();
    const draw = (labelMode: boolean) => (
      <CustomCodeLayout layout={layout} teamContext={teamContext}
        activeButtonIds={[]} activeLabelButtons={{}} isRecording={false}
        selectedTimelineLabels={[]} labelMode={labelMode}
        layoutContainerRef={React.createRef<HTMLDivElement>()} onButtonClick={press} />
    );
    const { container, rerender } = render(draw(false));
    const click = (id: string) => fireEvent.click(container.querySelector<HTMLElement>(
      '[data-code-window-button="' + id + '"]',
    )!);
    click(grid.id);
    click(entry.id);
    expect(press).toHaveBeenCalledTimes(1);
    expect(press.mock.calls[0][0].id).toBe(entry.id);
    rerender(draw(true));
    click(entry.id);
    expect(press).toHaveBeenCalledTimes(1);
    for (const period of ['', ' and "Early"']) {
      const selector = '"Origin":"Cross"' + period + ' where row = "Score"';
      entry.scriptSource = '$n = count ' + selector + '\nshow $n\nshow ' + selector;
      const read = () => collectInstanceCounts(resolveRecordingLayout(layout), rows, teamContext, true)
        .find(r => r.buttonId === entry.id && r.archivePreview);
      const result = read()!;
      const expected = period ? [rows[0]] : [rows[0], rows[2]];
      expect(result.count).toBe(expected.length);
      expect(rows.filter(s => matchesCount(s, result))).toEqual(expected);
      entry.scriptSource = entry.scriptSource.replace('Cross', 'Other');
      expect(read()).toBeUndefined();
    }
    for (const [second, count] of [['','label "Early"'],['','$time'],['$v=label "Other"','$time AND $v']]) {
      entry.scriptSource=['$time=label "Early"',second,'SHOW COUNT '+count+' WHERE ROW="Score"','SHOW $time'].join('\n');
      const result=collectInstanceCounts(resolveRecordingLayout(layout), rows, teamContext, true)
        .find(r=>r.buttonId===entry.id && r.archivePreview)!;
      expect(result.count).toBe(second?1:2);
      expect(rows.filter(r=>matchesCount(r,result))).toEqual(second?[rows[1]]:rows.slice(0,2));
      expect(result.movieSelection?.count).toBe(3);
      expect(rows.filter(r=>matchesCount(r,result.movieSelection!))).toEqual([rows[0],rows[1],rows[3]]);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('routes only a complete native filter table and one active selection, retaining the row count and broader movie',async()=>{
  const {filterPreview}=await import('./domain/archiveActions');
  const dir=mkdtempSync(join(tmpdir(),'choice-'));
  try {
    execFileSync(process.platform==='win32'?'python':'python3',['-B','scripts/tests/synthetic-links.py',dir]);
    const {layout}=makeNativeDraft(readFileSync(join(dir,'preview')),'Synthetic');
    const id=(s:string)=>layout.buttons.find(b=>b.scriptIdentifier===s)!.id;
    const choice=id('result1'), output=id('result'), other=id('result2');
    const press=vi.fn();
    const draw=(active:string[])=> <CustomCodeLayout layout={layout} teamContext={{team1Name:'',team2Name:''}}
     activeButtonIds={active} activeLabelButtons={{}} isRecording={false} selectedTimelineLabels={[]}
     layoutContainerRef={React.createRef<HTMLDivElement>()} onButtonClick={press}/>;
    const {container,rerender}=render(draw([]));
    const click=(id:string)=>fireEvent.click(container.querySelector<HTMLElement>('[data-code-window-button="'+id+'"]')!);
    click(output);
    click(choice);
    expect(press).toHaveBeenCalledTimes(1);
    rerender(draw([choice]));
    click(output);
    expect(press.mock.calls[1][0].id).toBe(output);
    const view=resolveRecordingLayout(layout,[choice]);
    const timeline=['A','B'].map(actionName=>({actionName,id:actionName,memo:'',startTime:0,endTime:4,labels:[{name:'Won'}]}));
    expect(filterPreview(view.actions,output,timeline)).toMatchObject({row:{count:1},movie:{count:2}});
    expect(view.unavailable.has(choice)).toBe(true);
    rerender(draw([choice,other]));
    click(output);
    expect(press).toHaveBeenCalledTimes(2);
    layout.buttons.find(b=>b.id===choice)!.scriptSource='EXIT';
    expect(resolveRecordingLayout(layout).actions?.switches.size??0).toBe(0);
  }finally{rmSync(dir,{recursive:true,force:true});}
});

it('requires an authenticated Time reader plus palette-backed switches and preserves each active target', async () => {
  const { applyPassiveLabels } = await import('./domain/passiveLabels');
  const dir = mkdtempSync(join(tmpdir(), 'time-'));
  try {
    execFileSync(process.platform === 'win32' ? 'python' : 'python3', [
      '-B', 'scripts/tests/synthetic-links.py', dir,
    ]);
    const bytes = readFileSync(join(dir, 'periods'));
    const { layout } = makeNativeDraft(bytes, 'Synthetic');
    const get = (id: string) => layout.buttons.find(b => b.scriptIdentifier === id)!;
    const first = get('p1'), second = get('p2'), watch = get('stage');
    const read = () => resolveRecordingLayout(layout, [first.id], undefined, [], [], true);
    const view = read();
    expect(resolveRecordingLayout(layout).actions?.switches.has(first.id)).toBeFalsy();
    expect(view.actions?.switches.has(first.id)).toBe(true);
    expect(view.passive?.toggles?.size).toBe(2);
    expect(view.unavailable.has(first.id)).toBe(true);
    expect(view.passive?.codes.has(first.id)).toBe(false);
    const press = vi.fn();
    const { container } = render(
      <CustomCodeLayout layout={layout} teamContext={{team1Name:'',team2Name:''}}
        activeButtonIds={[first.id]} activeLabelButtons={{}} isRecording={false} selectedTimelineLabels={[]}
        layoutContainerRef={React.createRef<HTMLDivElement>()} onButtonClick={press} recordingProjection={view}/>
    );
    for (const b of [first, watch])
      fireEvent.click(container.querySelector<HTMLElement>('[data-code-window-button="'+b.id+'"]')!);
    expect(press).toHaveBeenCalledTimes(1);
    expect(press.mock.calls[0][0].id).toBe(first.id);
    const row = (buttonId: string, scope='own') => ({
      source: {scope,buttonId}, teamName:'',startTime:1,leadTimeSeconds:0,lagTimeSeconds:0,
      activateTargets:[],activateTargetColors:{},
    });
    const a = get('source').id;
    const b = layout.buttons.find(b => b.name === 'B')!.id;
    const sessions = {a:row(a),b:row(b),c:row(a,'foreign'),d:{...row(b),labelGate:'blocked' as const}};
    const apply = (state: Parameters<typeof applyPassiveLabels>[1], held: string[]) =>
      applyPassiveLabels(view.passive,state,'own',2,held,view.unavailable);
    const both = apply(apply(sessions,[first.id]),[first.id,second.id]);
    for (const key of ['a','b'])
      expect(both[key].trackedLabels?.filter(t=>t.group==='Stage').map(t=>t.name)).toEqual(['Early','Late']);
    expect(both.c.trackedLabels).toBeUndefined();
    expect(both.d.trackedLabels).toBeUndefined();
    expect(apply(both,[first.id]).a.trackedLabels).toEqual(both.a.trackedLabels);
    const originalProgram=watch.scriptSource!;
    const choice='IF(BUTTON #"p1" STATE=1,$pick="Current",$pick="Later")';
    const stamp='IF(BUTTON #"source" STATE=1, ADD LABEL "View":$pick WITH ID "select")';
    watch.scriptSource=choice+'\n'+originalProgram+'\n'+stamp;
    const select=read();
    for(const held of [[],[first.id]]) {
      const result=applyPassiveLabels(select.passive,sessions,'own',2,held,select.unavailable);
      expect(result.a.trackedLabels?.filter(t=>t.group==='View').map(t=>t.name)).toEqual([held.length?'Current':'Later']);
      expect(result.c.trackedLabels).toBeUndefined();
      expect(result.d.trackedLabels).toBeUndefined();
    }
    watch.scriptSource=choice+'\n'+stamp;
    expect(read().passive).toBeUndefined();
    watch.scriptSource=originalProgram;
    const highlight = first.scriptSource!;
    first.scriptSource = highlight + '\nEXIT';
    expect(read().passive).toBeUndefined();
    first.scriptSource = highlight;
    first.nativeOrigin!.actionTypeRaw = 0;
    expect(read().passive).toBeUndefined();
    first.nativeOrigin!.actionTypeRaw = 1;
    get('lit').scriptIdentifier = 'absent';
    expect(read().passive).toBeUndefined();
    expect(readFileSync(join(dir,'periods'))).toEqual(bytes);
  } finally {
    rmSync(dir,{recursive:true,force:true});
  }
});

it('keeps a linked native Code on its own button when its displayed output and color change', () => {
  const dir = mkdtempSync(join(tmpdir(), 'linked-display-'));
  try {
    execFileSync(process.platform === 'win32' ? 'python' : 'python3', [
      '-B', 'scripts/tests/synthetic-links.py', dir,
    ]);
    const layout = readFamily(readFileSync(join(dir, 'statusOutput')), 'Draft');
    const direct = bindDirect(layout, layout)!;
    const [source,,event] = direct.session.controls;
    const press = vi.fn();
    const draw = (ids: string[], verified: boolean) => (
      <CustomCodeLayout layout={layout}
        recordingProjection={presentDirect(resolveRecordingLayout(layout,ids),
          verified ? direct : undefined, ids, {})}
        teamContext={{ team1Name: '', team2Name: '' }} activeButtonIds={ids}
        activeLabelButtons={{}} isRecording={ids.length > 0} selectedTimelineLabels={[]}
        layoutContainerRef={React.createRef<HTMLDivElement>()} onButtonClick={press} />
    );
    const {container,rerender} = render(draw([],false));
    const cell = () => container.querySelector<HTMLElement>(
      '[data-code-window-button="' + event.id + '"]',
    )!;
    const output = () => cell().querySelector('output')!;
    fireEvent.click(cell());
    expect(press).not.toHaveBeenCalled();
    rerender(draw([],true));
    expect(output().textContent).toBe('Ready code2');
    expect(getComputedStyle(output()).color).toBe('rgb(0, 0, 255)');
    rerender(draw([source.id],true));
    expect(output().textContent).toBe('Last A!');
    expect(getComputedStyle(output()).color).toBe('rgb(0, 255, 0)');
    fireEvent.click(output());
    expect(press).toHaveBeenCalledTimes(1);
    expect(press.mock.calls[0][0]).toMatchObject({id:event.id,name:'Event'});
    rerender(draw([source.id],false));
    expect(output()).toBeNull();
    fireEvent.click(cell());
    expect(press).toHaveBeenCalledTimes(1);
  } finally {
    rmSync(dir, {recursive:true,force:true});
  }
});

it('drives saved image layers from unrounded SHOW across an exclusive pair and reopen', async () => {
  const {createCodeWindowFilePayload,isCodeWindowFilePayload}=await import('./gateways/codeWindowRuntimeFileGateway');
  const dir=mkdtempSync(join(tmpdir(),'layers-'));
  try {
    execFileSync(process.platform==='win32'?'python':'python3',['-B','scripts/tests/synthetic-links.py',dir]);
    const bytes=readFileSync(join(dir,'dial'));
    const origin=readFamily(bytes,'Layers');
    for(const [key,from,to] of [
      ['north','ROUND($r,1)','ROUND($r,0)'],
      ['south','@"north"','@"mix"'],
      ['mix','@"south"','@"north"'],
    ]){
      const invalid=structuredClone(origin);
      const button=invalid.buttons.find(b=>b.scriptIdentifier===key)!;
      button.scriptSource=button.scriptSource!.replace(from,to);
      const direct=bindDirect(invalid,invalid);
      const projection=resolveRecordingLayout(invalid,[],undefined,[],[],direct);
      expect(projection.percentage?.displays.has(invalid.buttons.find(b=>b.scriptIdentifier==='slice59')!.id)).toBe(false);
    }
    const edited=structuredClone(origin);
    edited.buttons[0].name='Updated side';
    const copy:unknown=JSON.parse(JSON.stringify(createCodeWindowFilePayload(edited)));
    if(!isCodeWindowFilePayload(copy))throw Error('save');
    for (const layout of [origin,copy.layout]){
      const get=(key:string)=>layout.buttons.find(b=>b.scriptIdentifier===key)!;
      const session=bindDirect(origin,layout);
      if(!session)throw Error('pair');
      const base=presentDirect(resolveRecordingLayout(layout,[],undefined,[],[],session),session,[],{});
      expect(base.percentage?.displays.size).toBe(6);
      const press=vi.fn();
      const draw=(times:number[])=>{
        const entries=times.map((endTime,i)=>({id:String(i),actionName:get(i?'second':'source').name,startTime:0,endTime,labels:[],memo:''}));
        return <CustomCodeLayout layout={layout} recordingProjection={base} instanceCounts={percentagePreviews(base,entries)}
          teamContext={{team1Name:'',team2Name:''}} activeButtonIds={[]} activeLabelButtons={{}}
          isRecording={false} selectedTimelineLabels={[]} layoutContainerRef={React.createRef<HTMLDivElement>()} onButtonClick={press}/>;
      };
      const view=render(draw([5949,4051]));
      const cell=(key:string)=>view.container.querySelector<HTMLElement>('[data-code-window-button="'+get(key).id+'"]')!;
      const visible=()=>['slice59','slice60','slice61'].filter(x=>getComputedStyle(cell(x)).visibility!=='hidden');
      expect(cell('north').textContent).toContain('59.5%');
      expect(cell('south').textContent).toContain('40.5%');
      expect(visible()).toEqual(['slice59']);
      fireEvent.click(cell('slice59'));
      fireEvent.click(cell('north'));
      expect(press).not.toHaveBeenCalled();
      view.rerender(draw([595,405]));
      expect(visible()).toEqual(['slice60']);
      view.rerender(draw([605,395]));
      expect(visible()).toEqual(['slice61']);
      view.rerender(draw([]));
      expect(visible()).toEqual([]);
      expect(cell('north').textContent).not.toContain('%');
      expect(resolveRecordingLayout(layout).percentage?.displays.size).toBe(0);
      view.unmount();
    }
    expect(readFileSync(join(dir,'dial'))).toEqual(bytes);
  } finally {rmSync(dir,{recursive:true,force:true});}
});
