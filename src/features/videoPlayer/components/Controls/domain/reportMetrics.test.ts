import { collectReportSlices } from './reportSlices';
import { expect, it } from 'vitest';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';
import { resolveRecordingLayout } from './nativeRecordingEdges';
import { collectReportMetrics } from './reportMetrics';
import { matchesCount } from './instanceCounts';

const metric =
  '$t = LENGTH INSTANCES WHERE ROW = #"x"\nSHOW ROUND ($t,2)\nSHOW INSTANCES WHERE ROW = #"x"';
function button(
  ref: number,
  name: string,
  scriptSource?: string,
): CodeWindowButton {
  return {
    id: 'button-' + ref,
    name,
    x: 0,
    y: 0,
    width: 90,
    height: 40,
    type: 'native',
    scriptIdentifier: ref === 1 ? 'x' : 'item' + ref,
    scriptSource,
    nativeOrigin:
      ref === 1
        ? { ref, role: 'code', kind: 0 }
        : {
            ref,
            kind: 777,
            role: 'unsupported',
            shortcut: {
              keys: 'k',
              unmodifiedKeys: 'k',
              keyCode: 40,
              modifierFlags: 0,
            },
          },
  };
}
function layout(): CodeWindowLayout {
  return {
    id: 'one',
    name: 'Window',
    canvasHeight: 200,
    canvasWidth: 500,
    buttons: [button(1, 'First'), button(2, 'Duration', metric)],
    nativeDraft: {
      format: 'sportscode-edit-only-v1',
      offsetX: 0,
      offsetY: 0,
      fallbackRefs: [],
      omittedWindowFields: [],
      omittedButtonFields: [],
      omittedScriptFields: [],
      omittedLinkFields: [],
      links: [],
    },
  };
}
const scene = (
  id: string,
  startTime: number,
  endTime: number,
  actionName = 'First',
) => ({
  id,
  actionName,
  startTime,
  endTime,
  memo: 'note',
  labels: [{ name: 'Result' }],
});
it('follows changes to the actual source and the referenced name through a saved layout without granting a native role', () => {
  const raw = layout();
  const before = structuredClone(raw);
  const first = resolveRecordingLayout(raw);
  expect(first.layout?.buttons[1].type).toBe('native');
  expect(first.unavailable.has('button-2')).toBe(true);
  const rows = [scene('a', 2, 3), scene('b', 4, 6), scene('c', 2, 7, 'Other')];
  const [current] = collectReportMetrics(first, rows);
  expect(current.display).toBe('3 秒');
  expect(
    rows.filter((s) => matchesCount(s, current.inputs[0])).map((s) => s.id),
  ).toEqual(['a', 'b']);
  expect(collectReportMetrics(first, [scene('a', 1, 2.5)])[0].display).toBe(
    '1.5 秒',
  );
  expect(collectReportMetrics(first, [])[0].display).toBe('0 秒');
  expect(collectReportMetrics(first, [scene('a', 7, 4)])[0].value).toBeNull();
  expect(raw).toEqual(before);
  const reopened = JSON.parse(JSON.stringify(raw)) as CodeWindowLayout;
  reopened.buttons[0].name = 'Other';
  const [changed] = collectReportMetrics(
    resolveRecordingLayout(reopened),
    rows,
  );
  expect(changed.display).toBe('5 秒');
  expect(
    rows.filter((s) => matchesCount(s, changed.inputs[0])).map((s) => s.id),
  ).toEqual(['c']);
});

it('uses the same program in a locally authored file and keeps the evidence for each term separate', () => {
  const raw = layout();
  raw.buttons.push({
    ...button(3, 'Total'),
    type: 'action',
    nativeOrigin: undefined,
    scriptSource:
      '$a = COUNT "Result" WHERE ROW = "First"\n$b = COUNT "Result" WHERE ROW = "Other"\n$t = $a + $b\nSHOW $t',
  });
  const projected = resolveRecordingLayout(raw);
  expect(projected.unavailable.has('button-3')).toBe(true);
  const rows = [scene('a', 1, 2), scene('b', 2, 7, 'Other')];
  const [, sum] = collectReportMetrics(projected, rows);
  expect(sum.display).toBe('2件');
  expect(
    sum.inputs.map((q) =>
      rows.filter((s) => matchesCount(s, q)).map((s) => s.id),
    ),
  ).toEqual([['a'], ['b']]);
});

it('does not use linked, ambiguous, dynamic or partial programs', () => {
  for (const mutate of [
    (raw: CodeWindowLayout) =>
      raw.nativeDraft?.links.push({
        ref: 7,
        from: 1,
        to: 2,
        kind: 1,
        unresolved: false,
      }),
    (raw: CodeWindowLayout) =>
      raw.buttons.push({ ...button(4, 'Second'), scriptIdentifier: 'x' }),
    (raw: CodeWindowLayout) =>
      (raw.buttons[0].scriptSource = 'RENAME "Changed"'),
    (raw: CodeWindowLayout) =>
      (raw.buttons[1].scriptSource = metric + '\nRENAME "Changed"'),
  ]) {
    const raw = layout();
    mutate(raw);
    expect(
      collectReportMetrics(resolveRecordingLayout(raw), [scene('a', 1, 2)]),
    ).toEqual([]);
  }
});

it('recomputes LENGTH and its playable set after a label edit without enabling keys', () => {
  const raw = layout();
  raw.buttons[1].scriptSource =
    '$v = LENGTH "Result" WHERE ROW = #"x"\nSHOW $v';
  const runtime = resolveRecordingLayout(JSON.parse(JSON.stringify(raw)));
  expect(runtime.unavailable.has('button-2')).toBe(true);
  const clips = [
    scene('a', 1, 2.5),
    scene('b', 7, 9),
    scene('c', 3, 5, 'Other'),
  ];
  const read = () => collectReportMetrics(runtime, clips)[0];
  expect(read().display).toBe('3.5 秒');
  clips[0].labels = [];
  const current = read();
  expect(current.display).toBe('2 秒');
  expect(
    clips.filter((s) => matchesCount(s, current.inputs[0])).map((s) => s.id),
  ).toEqual(['b']);
  clips[1].labels.push({ name: 'Result' });
  expect(read().display).toBe('算出不可');
  clips[1].labels = [];
  expect(read().display).toBe('0 秒');
});

it('filters before slicing, recalculates the ordinal from the start, and never reorders the source', () => {
  const raw = layout();
  raw.buttons[1].scriptSource =
    '$clips = "Result" where row = #"x" limit 1, 1\nshow count $clips\nshow $clips';
  raw.buttons.push(
    button(3, 'Ordinal', '$t = LENGTH INSTANCE[-2]\nSHOW $t'),
    button(4, 'Last', "$r = INSTANCES WHERE ROW = #'x' LIMIT -1,-1\nSHOW $r"),
  );
  const runtime = resolveRecordingLayout(raw);
  expect(runtime.unavailable.has('button-2')).toBe(true);
  const rows = [
    scene('d', 11, 12),
    scene('b', 3, 4, 'Other'),
    scene('c', 8, 10),
    scene('a', 1, 2),
  ];
  const result = collectReportSlices(runtime, rows);
  expect(result.map((r) => r.items.map((x) => x.id))).toEqual([
    ['c'],
    ['c'],
    ['d'],
  ]);
  expect(result[1].display).toBe('2 秒');
  expect(rows.map((s) => s.id)).toEqual(['d', 'b', 'c', 'a']);
  const changed = collectReportSlices(
    runtime,
    rows.filter((x) => x.id !== 'c'),
  );
  expect(changed.map((r) => r.items.map((x) => x.id))).toEqual([
    ['d'],
    ['b'],
    ['d'],
  ]);
  expect(collectReportSlices(runtime, []).map((r) => r.display)).toEqual([
    '0件',
    '該当なし',
    '0件',
  ]);
  for (const invalid of [
    scene('z', 11, 12),
    scene('d', 12, 13),
    scene('z', NaN, 13),
  ]) {
    const last = collectReportSlices(runtime, [...rows, invalid])[2];
    expect(last.items).toEqual([]);
    expect(last.issue).toBeTruthy();
  }
  raw.nativeDraft?.links.push({
    ref: 7,
    from: 1,
    to: 2,
    kind: 1,
    unresolved: false,
  });
  expect(
    collectReportSlices(resolveRecordingLayout(raw), rows).map(
      (r) => r.filter.name,
    ),
  ).toEqual(['Ordinal']);
});

it('uses one row exclusion and GROUP filter for each displayed count and its evidence', () => {
  const raw = layout();
  const common = ' WHERE GROUP = "Play" AND ROW != "First"';
  raw.buttons[1].scriptSource = [
    '$a = COUNT "Result" AND NOT "Invalid" AND NOT "Offside"' + common,
    '$b = COUNT "Result"' + common,
    '$ratio = $a / $b',
    'SHOW ROUND ($ratio * 100, 0)',
  ].join('\n');
  const tagged = (id: string, label: string, group = 'Play', row = 'Other') => ({
    ...scene(id, 1, 3, row),
    labels: [{ name: 'Result' }, { name: 'Result' }, { name: label, group }],
  });
  const rows = [
    tagged('a', 'Won'), tagged('b', 'Invalid'), tagged('c', 'Offside'),
    tagged('d', 'Won', 'Different'), tagged('e', 'Won', 'Play', 'First'),
  ];
  const read = () => collectReportMetrics(resolveRecordingLayout(raw), rows);
  const [metric] = read();
  expect(metric.display).toBe('33%');
  expect(metric.inputs.map(input => rows.filter(s => matchesCount(s, input)).map(s => s.id)))
    .toEqual([['a'], ['a', 'b', 'c']]);
  raw.nativeDraft!.omittedScriptFields.push('unknown');
  expect(read()).toEqual([]);
});

it('uses the selected timeline, true time bounds and simultaneous duration through native Report and reopening',()=>{
  const raw=layout();
  raw.buttons= [raw.buttons[0], ...[
    'SHOW END instances',
    '$time = END "Result" where row = #"x"\nSHOW $time',
    '$var = START "Result"\nSHOW ROUND($var,1)',
    '$var = OVERLAP_LENGTH instances\nSHOW ROUND($var,1)',
    'SHOW DECIMAL(LENGTH instances where row = #"x", 2)',
  ].map((source,i)=>button(2+i,'Output '+i,source))];
  const rows=[scene('a',3,4),scene('b',2,9),scene('c',1,5,'Other'),scene('d',8,11,'Other'),scene('e',11,12,'Other')];
  const before=structuredClone(rows);
  const read=(source:CodeWindowLayout, clips=rows)=>{
    const projection=resolveRecordingLayout(source);
    for (const b of source.buttons.slice(1)) expect(projection.unavailable.has(b.id)).toBe(true);
    return collectReportMetrics(projection,clips).map(r=>r.display);
  };
  // Two or more scenes on [2,5) and [8,9). Never sum pairwise overlaps.
  expect(read(raw)).toEqual(['12 秒','9 秒','1 秒','4 秒','8.00']);
  expect(read(JSON.parse(JSON.stringify(raw)), rows.slice(0,3))).toEqual(['9 秒','9 秒','1 秒','3 秒','8.00']);
  expect(read(raw,[])).toEqual(['-1','-1','算出不可','0 秒','0.00']);
  expect(read(raw,[scene('bad',3,2)])).toEqual(Array(5).fill('算出不可'));
  expect(rows).toEqual(before);
  raw.nativeDraft!.omittedLinkFields.push('unknown');
  expect(read(raw)).toEqual([]);
});

it('returns only original clips from the row chosen in both OVERLAP outputs',()=>{
  const raw=layout();
  const query='$pair = overlap ("Result" where row = "First", instances where row = "Other")\nshow $pair where row = "Other"\n$n = count $pair where row = "Other"\nshow $n';
  raw.buttons[1].scriptSource=query;
  const rows=[scene('last',5,7,'Other'),scene('a',2,5),scene('b',2,3),scene('first',0,2,'Other'),scene('hit',1,4,'Other'),scene('empty',3,3,'Other')];
  const read=()=>collectReportSlices(resolveRecordingLayout(raw),rows);
  expect(read()[0].items).toEqual([rows[4]]);
  expect(read()[0].display).toBe('1件');
  rows[1].endTime=6;
  expect(read()[0].items.map(i=>i.id)).toEqual(['hit','last']);
  for (const invalid of [query+'\nEXIT',query.replace('count $pair','count $other'),query.replace('show $pair where row = "Other"','show $pair where row = "First"'),query.replaceAll('"Other"','"First"')]){
    raw.buttons[1].scriptSource=invalid;
    expect(read()).toEqual([]);
  }
});

it('preserves exact decimal endpoint differences across directed rounding boundaries',()=>{
 const raw=layout();
 raw.buttons=[raw.buttons[0],...['DECIMAL','FLOOR','CEILING'].map((method,i)=>button(i+2,'Value '+i,'SHOW '+method+'(LENGTH instances where row = #"x", 2)'))];
 const read=(start:number,end:number)=>collectReportMetrics(resolveRecordingLayout(raw),[scene('c',start,end)]).map(r=>r.display);
 expect(read(1.1,1.4)).toEqual(['0.30','0.3 秒','0.3 秒']);
 expect(read(1.1,1.400001)).toEqual(['0.30','0.3 秒','0.31 秒']);
});

it('returns a position within the subset and only the first matching original scene for review',()=>{
  const raw=layout();
  const field=raw.buttons[1];
  field.scriptSource='$place = INDEX OF "Result" IN INSTANCES WHERE ROW = #"x" LIMIT 1,-1\nSHOW $place';
  const selected=scene('chosen',13,15);
  const clips=[scene('last',16,20),scene('other',7,9,'Other'),selected,
    scene('skipped',2,5),{...scene('earlier',6,8),labels:[]}];
  const read=()=>collectReportSlices(resolveRecordingLayout(structuredClone(raw)),clips)[0];
  expect(read()).toMatchObject({display:'2',items:[selected],filter:{count:1}});
  expect(read().items[0]).toBe(selected);
  clips.push(scene('tie',13,14));
  expect(read()).toMatchObject({display:'算出不可',items:[]});
  clips.pop();
  field.scriptSource='SHOW INDEX OF "Missing" IN INSTANCES';
  expect(read()).toMatchObject({display:'0',items:[]});
  field.scriptSource='SHOW INDEX OF "Result" IN INSTANCES LIMIT 1';
  expect(read()).toMatchObject({display:'1',items:[{id:'skipped'}]});
  field.nativeOrigin!.scriptRegularExpression=true;
  expect(read()).toBeUndefined();
});

it('UNIQUE selects non-overlapping originals on the named side and cannot silently switch sides',()=>{
  const raw=layout();
  const query='$u = UNIQUE(instances where row = "First",instances where row = "Other")\nshow $u where row = "First"\n$n = count $u where row = "First"\nshow $n';
  raw.buttons[1].scriptSource=query;
  const rows=[scene('c',9,11),scene('a',0,3),scene('b',2,8,'Other'),scene('x',8,8)];
  const read=()=>collectReportSlices(resolveRecordingLayout(raw),rows);
  expect(read()[0].items).toEqual([rows[0]]);
  expect(read()[0].items[0]).toBe(rows[0]);
  rows[0].id='a';
  expect(read()[0].issue).toBeTruthy();
  raw.buttons[1].scriptSource=query.replace('count $u where row = "First"','count $u where row = "Other"');
  expect(read()).toEqual([]);
});

it('OPEN and FROM read only an explicit player summary, not the selected report tab',()=>{
  const raw=layout();
  const read=(script:string)=>{
    raw.buttons[1].scriptSource=script;
    const view=resolveRecordingLayout(raw);
    return collectReportSlices(view,[],{names:['Alpha','Beta'],rows:[['First',2],['Other',1]],total:3});
  };
  expect(read('if ("Beta" OPEN, show "Yes")')[0]).toMatchObject({display:'Yes',summary:true,items:[]});
  expect(read('if ("Closed" OPEN, show "Yes")')).toEqual([]);
  expect(read('SHOW COUNT INSTANCES FROM ALL TIMELINES WHERE ROW = "First"')[0].display).toBe('2件');
  expect(read('SHOW COUNT INSTANCES FROM ALL TIMELINES')[0].display).toBe('3件');
  expect(collectReportSlices(resolveRecordingLayout(raw),[])[0].issue).toBeTruthy();
  expect(read('SHOW COUNT INSTANCES FROM ALL TIMELINES\nEXIT')).toEqual([]);
});

it('restores named FROM counts for complete native scripts with a matched, read-only summary', () => {
  const doc = layout();
  const label = {timelines:['One, A','Two'], row:'First', label:'Success'};
  const group = 'FROM "One, A", "Two" WHERE ROW = "First"';
  const open = {names:['One, A','Two','Extra'],rows:[['First',8] as [string,number]],total:8,
    named:[[label,3] as [typeof label,number]]};
  const read = (text:string) => {
    doc.buttons[1].scriptSource = text;
    const saved = JSON.parse(JSON.stringify(doc));
    const view = resolveRecordingLayout(saved);
    expect(view.unavailable.has('button-2')).toBe(true);
    return collectReportSlices(view,[scene('a',0,1)],open);
  };
  const query = 'count "Success" ' + group;
  expect(read('$result = ' + query + '\nshow $result')[0]).toMatchObject({
    display:'3件', items:[], summary:true,
  });
  expect(read('show ' + query)[0].display).toBe('3件');
  expect(read('show ' + query.replace('Two','Missing'))[0].issue).toBeTruthy();
  expect(read('show ' + query.replace('Success','Other'))[0].issue).toBeTruthy();
  expect(read('$r = count instances from all timelines\nshow $r')[0].display).toBe('8件');
  for (const script of [
    'show ' + query.replace('Two','One, A'),
    'show ' + query.replace('Two',''),
    '$r = ' + query + '\nshow $other',
    'show ' + query + '\nPUSH BUTTON DOWN',
    'show ' + query + ' limit 0,2',
  ]) expect(read(script)).toEqual([]);
});

it('uses original IDs from two qualified COUNT operands and refuses an ambiguous denominator', () => {
  const scriptSource = [
    '$w = COUNT "Period":"Second" AND "Outcome":"Won" WHERE ROW = "Entry"',
    '$l = COUNT "Period":"Second" AND "Outcome":"Lost" WHERE ROW = "Entry"',
    '$total = $w + $l',
    '$share = $w / $total',
    'SHOW ROUND ($share * 100, 0)',
  ].join('\n');
  const data = ['Won','Lost','Unknown','Won','Lost','Lost'].map((name,i) => ({
    ...scene(String(i),i,i+1,i === 5 ? 'Other' : 'Entry'),
    labels:[{group:'Period',name:i === 4 ? 'First' : 'Second'}, {group:'Outcome',name}],
  }));
  const model = resolveRecordingLayout({
    id:'test',name:'Test',canvasWidth:160,canvasHeight:100,
    buttons:[{id:'share',name:'Share',type:'inactive',x:0,y:0,width:140,height:50,scriptSource}],
  });
  const read = () => collectReportMetrics(model,data);
  const [metric] = read();
  expect(metric.display).toBe('67%');
  expect(metric.inputs.map(input => data.filter(s => matchesCount(s,input)).map(s => s.id)))
    .toEqual([['0','3'], ['1']]);
  data[1].labels.push(data[1].labels[1]);
  expect(read()).toEqual([]);
  expect(collectReportMetrics(model,[data[2]])[0].display).toBe('分母なし');
});

it('projects a saved native label value and numeric occurrences without granting a role', () => {
  const raw = layout();
  const select = '$events = instances where row = #"x"';
  raw.buttons[1].scriptSource =
    select + ' limit -1,1\nshow string ($events,"Play")';
  raw.buttons.push(
    button(3, 'Numbers on row', select + '\nshow number count ($events)'),
    button(4, 'Numbers on timeline', 'show NUMBER COUNT (instances)'),
  );
  const fromDisk = JSON.parse(JSON.stringify(raw));
  const runtime = resolveRecordingLayout(fromDisk);
  const last = {
    ...scene('last', 4, 5),
    labels: [
      { group: 'Other', name: 'Ignore' },
      { group: 'Play', name: 'First label' },
      { group: 'Play', name: 'Second label' },
    ],
  };
  const first = {
    ...scene('first', 1, 2),
    labels: [{ name: '0' }, { name: '3.5' }, { name: '3.5' }],
  };
  const other = { ...scene('other', 8, 9, 'Other'), labels: [{ name: '1' }] };
  const values = collectReportSlices(runtime, [last, other, first]);
  expect(values.map((r) => [r.display, r.items.map((i) => i.id)])).toEqual([
    ['First label', ['last']],
    ['3件', ['first']],
    ['4件', ['first', 'other']],
  ]);
  for (const b of raw.buttons.slice(1)) {
    expect(runtime.unavailable.has(b.id)).toBe(true);
    expect(runtime.slices?.get(b.id)?.movie).toBeUndefined();
  }
  const absent = collectReportSlices(runtime, [last, scene('later', 6, 7)])[0];
  expect(absent.items).toEqual([]);
  expect(absent.display).toBe('該当なし');
  expect(
    collectReportSlices(runtime, [last, scene('same', 4, 6)])[0].issue,
  ).toBeTruthy();
  for (const name of ['3,5', '20ms', '2e2', '３', '1234567890123456']) {
    const partial = collectReportSlices(runtime, [
      first,
      { ...last, labels: [{ name }] },
    ])[1];
    expect(partial.issue).toBeTruthy();
    expect(partial.items).toEqual([]);
  }
  expect(fromDisk).toEqual(raw);
  raw.nativeDraft!.omittedScriptFields.push('unknown');
  expect(
    collectReportSlices(resolveRecordingLayout(raw), [first, last]),
  ).toEqual([]);
});

it('scopes repeated group values and numeric labels before selecting source scenes', () => {
  const raw = layout();
  raw.buttons[1].scriptSource = 'show unique string ("Rival",1)';
  raw.buttons.push(
    button(
      3,
      'On row',
      '$e = instances where row = #"x"\nSHOW UNIQUE STRING ($e,"Rival",1)',
    ),
    button(
      4,
      'On side',
      '$s = "Side"."Home"\nSHOW UNIQUE STRING($s,"Rival",1)',
    ),
    button(5, 'On group', 'show NUMBER COUNT (instances, "Score")'),
    button(
      6,
      'On group and row',
      '$e = instances where row = #"x"\nSHOW NUMBER COUNT ($e, "Score")',
    ),
  );
  const runtime = resolveRecordingLayout(JSON.parse(JSON.stringify(raw)));
  const home = {
    ...scene('a', 0, 1),
    labels: [
      { group: 'Rival', name: 'West' },
      { group: 'Rival', name: 'West' },
      { group: 'Side', name: 'Home' },
      { group: 'Score', name: '2' },
      { group: 'Score', name: '3' },
      { group: 'Clock', name: '2ms' },
    ],
  };
  const other = {
    ...scene('b', 2, 3, 'Second'),
    labels: [
      { group: 'Rival', name: 'East' },
      { group: 'Other', name: 'Home' },
      { group: 'Side', name: 'Visitor' },
      { group: 'Score', name: '0' },
    ],
  };
  const again = { ...home, id: 'c', startTime: 4, endTime: 5 };
  const values = collectReportSlices(runtime, [again, other, home]);
  expect(values[0].issue).toBeTruthy();
  expect(values.map((r) => [r.display, r.items.map((i) => i.id)])).toEqual([
    ['算出不可', []],
    ['West', ['a', 'c']],
    ['West', ['a', 'c']],
    ['5件', ['a', 'b', 'c']],
    ['4件', ['a', 'c']],
  ]);
  expect(collectReportSlices(runtime, [again, home])[0].display).toBe('West');
  expect(collectReportSlices(runtime, [other])[2].items).toEqual([]);
  expect(
    collectReportSlices(runtime, [
      { ...home, labels: [...home.labels, { group: 'Score', name: '3s' }] },
    ])[3].issue,
  ).toBeTruthy();
  for (const b of raw.buttons.slice(1))
    expect(runtime.unavailable.has(b.id)).toBe(true);
});

it('binds NUMBER to one source scene before reading a numeric label, with no record permission', () => {
  const raw = layout();
  raw.buttons[1].scriptSource = 'SHOW NUMBER(INSTANCES)';
  raw.buttons.push(button(3,'Second','$part = instances where row = #"x"\nshow number ($part,2)'));
  const scripted = resolveRecordingLayout(JSON.parse(JSON.stringify(raw)));
  const first = {...scene('f',1,2),labels:[{name:'zero'},{name:'0'},{name:'9'}]};
  const other = {...scene('o',2,3,'Other'), labels:[{name:'17'}]};
  const second = {...scene('s',3,4),labels:[{name:'2.5'}]};
  const third = {...scene('t',5,6),labels:[{name:'6'}]};
  const read = (items: Parameters<typeof collectReportSlices>[1]) =>
    collectReportSlices(scripted, items);
  expect(read([third,second,first,other]).map(r=>[r.display,r.items.map(i=>i.id)])).toEqual([
    ['0',['f']],['2.5',['s']],
  ]);
  expect(read([first,other])[1]).toMatchObject({display:'該当なし',items:[]});
  expect(read([first, {...second,labels:[]},third])[1]).toMatchObject({display:'該当なし',items:[]});
  for(const list of [
    [first,{...second,labels:[{name:'2,5'},{name:'5'}]}],
    [first,second,{...third,startTime:3}],
    [first,{...second,id:'f'}],
  ]) expect(read(list)[1]).toMatchObject({display:'算出不可',items:[]});
  for(const b of raw.buttons.slice(1)){
    expect(scripted.unavailable.has(b.id)).toBe(true);
    expect(scripted.slices?.get(b.id)?.movie).toBeUndefined();
  }
});

it('selects by time and labels before LIMIT and numeric extraction, preserving unique footage', () => {
  const raw = layout();
  raw.buttons[1].scriptSource = '$s=instances where row="First" and start time>1 limit 1\n$n=number($s)\nshow $n';
  raw.buttons.push(
    button(3,'By outcome','$s="Outcome":"Won" where row="First"\nshow number count($s,"Points")'),
    button(4,'Across rows','$s="Won" limit 1,1\nshow string($s,"Player")'),
    button(5,'By period','$s=instances where start time>=2 and end time<4\nshow unique string($s,"Player",1)'),
    button(6,'Only counted','$s=instances limit 1,1\nshow number count($s,"Points")'),
  );
  const s=resolveRecordingLayout(JSON.parse(JSON.stringify(raw)));
  const row=(id:string,t:number,name:string,won:boolean)=>({...scene(id,t,t+0.75),labels:[
    {group:'Player',name},{group:'Outcome',name:won?'Won':'Lost'},
    {group:'Points',name:'5'},{group:'Points',name:'0'},
  ]});
  const a=row('a',1,'Lee',true), b=row('b',2,'Pat',false), c=row('c',3,'Pat',true);
  const results=collectReportSlices(s,[c,a,b]);
  expect(results.map(r=>[r.display,r.items.map(x=>x.id)])).toEqual([
    ['5',['b']],['4件',['a','c']],['Pat',['c']],['Pat',['b','c']],['2件',['b']],
  ]);
  const tied=collectReportSlices(s,[a,b,{...c,startTime:2}]);
  expect(tied[0]).toMatchObject({display:'算出不可',items:[]});
  expect(tied[4]).toMatchObject({display:'算出不可',items:[]});
  expect(collectReportSlices(s,[a,b,{...c,endTime:-1}])[3].issue).toBeTruthy();
  expect(s.metricDisplays?.size ?? 0).toBe(0);
  for(const b of raw.buttons.slice(1)){
    expect(s.unavailable.has(b.id)).toBe(true);
    expect(s.slices?.get(b.id)?.movie).toBeUndefined();
  }
});

it('measures one bounded set per timeline and never grants a movie or recording', () => {
  const raw = layout();
  const source = '$s=instances where row=#"x" and start time>1 limit -2,2';
  raw.buttons[1].scriptSource = source+'\n$t=length $s\nshow $t';
  raw.buttons.push(button(3,'Recent',source+'\nshow count $s'));
  const runtime=resolveRecordingLayout(JSON.parse(JSON.stringify(raw)));
  const read=(items:Parameters<typeof collectReportSlices>[1])=>collectReportSlices(runtime,items);
  const a=scene('a',1,1.5), b=scene('b',2,2.2), c=scene('c',3.1,3.4), d=scene('d',4,4.5);
  const all=read([d,scene('x',5,6,'Other'),b,c,a]);
  expect(all.map(r=>[r.display,r.items.map(i=>i.id)])).toEqual([
    ['0.8 秒',['c','d']],['2件',['c','d']],
  ]);
  expect(all[0].items[0]).toBe(c);
  for (const bad of [{...b,startTime:3.1,endTime:3.2},{...b,id:'c'},{...b,endTime:1},{...b,startTime:NaN}])
    for (const r of read([bad,c,d])) expect(r).toMatchObject({display:'算出不可',items:[]});
  for (const item of raw.buttons.slice(1)) {
    expect(runtime.slices?.get(item.id)?.movie).toBeUndefined();
    expect(runtime.unavailable.has(item.id)).toBe(true);
  }
});

it('applies saved row ordinals before time limits and evidence, never deriving row order from event order', () => {
  const raw = layout();
  raw.buttons[1].scriptSource = '$set = instances where row <= 2 limit -1,1\nshow length $set';
  raw.buttons.push(
    button(3,'Value','$set = instances where row = 2 limit 1\nshow string ($set,"Outcome")'),
    button(4,'Count','SHOW COUNT INSTANCES WHERE ROW != 2 LIMIT 2'),
    button(5,'Points','$set = instances where row = 2 limit 1\nSHOW NUMBER COUNT ($set, "Points")'),
  );
  const runtime = resolveRecordingLayout(JSON.parse(JSON.stringify(raw)));
  const rows = [{name:'Empty'}, {name:'First'}, {name:'Other'}];
  const data = [
    scene('older',0,1,'Other'),scene('new',7,10),
    {...scene('first',2,4),labels:[{group:'Outcome',name:'Win'},{group:'Points',name:'3'}]},
  ];
  const values=collectReportSlices(runtime,data,undefined,rows);
  expect(values.map(r=>[r.display,r.items.map(i=>i.id)])).toEqual([
    ['3 秒',['new']],['Win',['first']],['1件',['older']],['1件',['first']],
  ]);
  for (const incomplete of [undefined,rows.slice(1,2),[...rows,...rows]]) {
    const result=collectReportSlices(runtime,data,undefined,incomplete);
    expect(result).toHaveLength(4);
    expect(result.every(r=>r.issue && !r.items.length)).toBe(true);
  }
  for(const b of raw.buttons.slice(1))expect(runtime.unavailable.has(b.id)).toBe(true);
});
