import { timelineCountRequest } from './openOutput';
import { it, expect } from 'vitest';
import { parseReportSlice } from './reportSlice';
import { parseInstanceCount } from './instanceCount';
const names = {
  row: new Map([['code', 'Variable']]),
  label: new Map([['tag', 'Shot']]),
};
const read = (s: string) => parseReportSlice(s, names);

it('recognizes the bounded Hudl row, label and index forms only for Report', () => {
  for (const text of [
    '$t = LENGTH INSTANCE[2]\nSHOW $t',
    '$x = LENGTH INSTANCES[-3]\nSHOW $x',
    '$var = instances limit 4, 2\nshow count $var',
    "$lastinstance = instances where row = #'code' limit -1,-1\nshow $lastinstance",
    '$var1 = #"tag" where row = #"code" limit 4\r\nshow count $var1\nshow $var1',
  ]) {
    expect(read(text)).toBeDefined();
    expect(parseInstanceCount(text, names)).toBeUndefined();
  }
  expect(
    read('$q = "LIMIT 2" where row = "A" limit 2\nshow $q')?.query.labels?.left,
  ).toBe('LIMIT 2');
});

it.each(['0', '1.0', '-0', '1+1', '99999999999999999999', '2] + INSTANCE[3'])(
  'rejects unsafe or unsupported index %s',
  (item) => {
    expect(read('$t = LENGTH INSTANCE[' + item + ']\nSHOW $t')).toBeUndefined();
  },
);
it.each([
  'instances limit -1,-2',
  'instances limit -0,-1',
  'instances limit 0,-0',
  'instances limit -1',
  'instances limit 9007199254740992,-1',
  'instances limit -2,-9007199254740992',
  'instances limit 0',
  'instances limit 0,0',
  'instances limit 2 extra',
  'instances limit 2.3',
  'instances limit 1,2,3',
  'instances limit 9999999999999999999',
  'instances where row = #"missing" limit 2',
  'instances where row = "A" limit 2\nRENAME "X"',
  'instances limit 2\nSHOW $wrong',
  'instances where row = "A LIMIT 5"',
  '"Shot" where row = "A" limit 2\nSHOW COUNT $wrong',
])('rejects unknown or partial program %#', (input) => {
  expect(read('$v = ' + input + '\nSHOW $v')).toBeUndefined();
});

it('reads the complete INDEX OF command, restricting the unbounded LIMIT to that operation', () => {
  expect(
    read('show index of "LIMIT" in instances where row = "A" limit 1,-1'),
  ).toEqual({
    query: { kind: 'row', row: 'A' },
    range: { kind: 'firstLabel', label: 'LIMIT', offset: 1 },
  });
  expect(
    read(
      '$x = INDEX OF #"tag" IN INSTANCES WHERE ROW = #"code" LIMIT 2,4\nSHOW $x',
    ),
  ).toEqual({
    query: { kind: 'row', row: 'Variable' },
    range: { kind: 'firstLabel', label: 'Shot', offset: 2, take: 4 },
  });
  for (const s of [
    'SHOW INDEX OF #"unknown" IN INSTANCES',
    'SHOW INDEX OF "two" IN "other"',
    'SHOW INDEX OF "A" IN INSTANCES LIMIT -1,-1',
    'SHOW INDEX OF "A" IN INSTANCES LIMIT 1,-2',
    'SHOW INDEX OF "A" IN INSTANCES LIMIT 0',
    'SHOW INDEX OF "A" IN INSTANCES LIMIT 9007199254740991,2',
    '$x=INDEX OF "A" IN INSTANCES\nSHOW $other',
    'SHOW INDEX OF "A" IN INSTANCES\nPUSH BUTTON DOWN "X"',
  ])
    expect(read(s), s).toBeUndefined();
  expect(
    parseReportSlice('show index of "X" in instances', names, false),
  ).toBeUndefined();
});

it('scopes literal and bound outputs to the same guarded rows and rejects extra effects', () => {
  const expr = 'COUNT "Stage":"Middle" FROM ALL TIMELINES WHERE ROW="Play"';
  const source = '$n=' + expr + '\nIF ("One" OPEN, SHOW $n)';
  expect(read(source)?.range).toEqual({
    kind:'filteredAll', selection:{row:'Play',pairs:[{group:'Stage',name:'Middle'}]}, whenOpen:'One',
  });
  expect(read(source)).toEqual(read('IF ("One" OPEN, SHOW ' + expr + ')'));
  expect(read(source.replace('ALL TIMELINES','"ALL TIMELINES"'))?.range)
    .toMatchObject({kind:'named',request:{timelines:['ALL TIMELINES']}});
  expect(read('SHOW COUNT "Won" FROM ALL TIMELINES WHERE ROW="Entry"')?.range)
    .toEqual({kind:'filteredAll',selection:{label:'Won',row:'Entry'}});
  for (const wrong of [
    source.replace('SHOW $n','SHOW $x'),source.replace('SHOW $n','SHOW $n, EXIT'),
    source.replace('One',' '),source.replace('TIMELINES','TIMELINES, "Other"'),
    source.replace('COUNT','SHOW COUNT'),source.replace('Middle',''),source+'\nEXIT',
  ]) expect(read(wrong)).toBeUndefined();
  expect(parseReportSlice(source,names,false)).toBeUndefined();
});

it('guards inert readouts and whole FROM requests without executing a partial branch', () => {
  const count = 'COUNT "A" FROM ALL TIMELINES WHERE ROW="Work"';
  const direct = 'IF ("Check" NOT OPEN, SHOW ' + count + ')';
  const bound = '$k=' + count + '\nIF ("Check" NOT OPEN, SHOW $k)';
  expect(read(direct)?.range).toMatchObject({
    kind:'filteredAll',whenOpen:'Check',negated:true,
  });
  expect(read(bound)).toEqual(read(direct));
  const named = read(direct.replace('ALL TIMELINES', '"Check"'))?.range;
  if (named?.kind !== 'named') throw Error('Missing request');
  for (const names of [undefined, [], ['Other'], ['Other', 'Check']])
    expect(timelineCountRequest(named, names)).toBeUndefined();
  expect(read('IF ("Check" NOT OPEN, SHOW "Check source")')?.range).toEqual({
    kind:'open',name:'Check',negated:true,output:'Check source',
  });
  for (const invalid of [
    direct.replace('Check',' '),bound.replace('SHOW $k','SHOW $K'),
    bound.replace('NOT OPEN','NOT NOT OPEN'),direct + '\nEXIT',
    'IF ("Check" NOT OPEN, SHOW "ok", PUSH BUTTON DOWN "X")',
    'IF ("Check" NOT OPEN, IF ("Other" OPEN, SHOW "ok"))',
  ]) expect(read(invalid), invalid).toBeUndefined();
  expect(parseReportSlice(direct,names,false)).toBeUndefined();
});

it('uses the signed operands only in complete, scoped read programs',()=>{
  for(const pair of ['-2,-2','-1,-1','1,-1','-3,2']){
    const script='$v = instances limit '+pair+'\nSHOW COUNT $v';
    expect(read(script)?.range).toMatchObject({kind:'limit',offset:Number(pair.split(',')[0]),take:Number(pair.split(',')[1])});
    expect(parseReportSlice(script,names,false)).toBeUndefined();
    expect(parseInstanceCount(script,names)).toBeUndefined();
  }
});

it('binds both times of a movie to one latest labelled event and consumes the paired SHOWs',()=>{
  const source=[
    '$base = END "Flag" where row = "Gate" LIMIT -1,1',
    '$limit = $base + 30',
    '$events = ("Won" OR "Lost") where row != "Other" and start time > $base and end time < $limit',
    'show count $events',
    'show $events',
  ].join('\n');
  expect(read(source)).toEqual({
    range:{kind:'afterEvent',anchor:{kind:'row',row:'Gate',labels:{left:'Flag'}},seconds:30},
    query:{kind:'row',row:'Other',exclude:true,labels:{left:'Won',operator:'or',right:'Lost'}},
  });
  expect(parseReportSlice(source,names,false)).toBeUndefined();
  for(const unsafe of [
    source.replace('> $base','> $limit'),source.replace('< $limit','< $x'),
    source.replace('show $events','show $base'),source.replace('30','0'),
    source.replace('-1,1','0,1'), source.replace(' OR ',' AND '),
    source.replace('$limit =','$BASE ='),source.replace('!=','='),source.replace('>', '>='),
    source.replace('Flag','Flag" or "Other'),source+'\nPUSH BUTTON DOWN',
  ])expect(read(unsafe)).toBeUndefined();
});

it('binds only whole STRING and NUMBER COUNT readouts to the selected variable', () => {
  const source =
    '$play = instances where row = "Possession" limit -1,1\nshow string ($play,"Play")';
  expect(read(source)).toEqual({
    query: { kind: 'row', row: 'Possession' },
    range: { kind: 'lastString', group: 'Play' },
  });
  expect(parseReportSlice(source, names, false)).toBeUndefined();
  for (const value of [
    source.replace('$play,', '$other,'),
    source.replace('-1,1', '-2,1'),
    source.replace('"Play"', '" "'),
    source + '\nSHOW $play',
    'show number count (instances) + 1',
    'show number count (instances)\nADD LABEL "bad"',
    '$q = instances where row != "A"\nSHOW NUMBER COUNT($q)',
    '$q = instances where row = "A"\nSHOW NUMBER COUNT($r)',
    'SHOW UNIQUE STRING ("Play",2)',
    'SHOW UNIQUE STRING ($other, "Play",1)',
    '$v = "Side"."A"\nSHOW UNIQUE STRING ("Play",1)',
    '$v = "Side".""\nSHOW UNIQUE STRING ($v,"Play",1)',
    '$v = "Side"."A"\nSHOW UNIQUE STRING ($v,"Play",1)\nADD LABEL "bad"',
    'SHOW NUMBER COUNT (instances," ")',
    'SHOW NUMBER COUNT (instances,"Side",2)',
    'SHOW NUMBER COUNT (instances,"Side")\nPUSH BUTTON DOWN',
  ])
    expect(read(value)).toBeUndefined();
});

it('rejects unknown NUMBER arguments, undeclared references and side effects', () => {
  const row = '$set = instances where row = "A"\n';
  for(const text of [row+'SHOW NUMBER($missing,2)',row+'SHOW NUMBER(instances)',
    'SHOW NUMBER($set,1)', 'SHOW NUMBER(instances,0)', 'SHOW NUMBER(instances,-1)',
    'SHOW NUMBER(instances,1.5)', 'SHOW NUMBER(instances,1,"Score")',
    row+'SHOW NUMBER($set,1)\nADD LABEL "x"']) expect(read(text)).toBeUndefined();
  expect(parseReportSlice('SHOW NUMBER(instances)',names,false)).toBeUndefined();
});

it('binds each selector once and never treats result text as script source', () => {
  const lead = '$who=BUTTON NAME "code"\n$which=BUTTON NAME "tag"\n';
  const readout = '$events=$which WHERE ROW=$who AND START TIME>=00:01:02.45 LIMIT 1,2\n$result=NUMBER COUNT($events,"Points")\nSHOW $result';
  expect(read(lead+readout)).toMatchObject({
    query:{row:'Variable',labels:{left:'Shot'},times:[{field:'startTime',comparison:'>=',seconds:62.45}]},
    range:{kind:'numberCount',group:'Points',limit:{offset:1,take:2}},
  });
  for(const bad of [
    lead+readout.replace('$result=', '$EVENTS='),
    lead+readout.replaceAll('$result','$Who'),
    lead+readout.replace('$which WHERE','"Shot" WHERE'),
    lead+readout.replace('$who AND','$which AND'),
    lead+readout.replace('1,2','0,0'),
    lead+readout.replace('SHOW $result','SHOW $events'),
    lead+readout+'\nADD LABEL "Side":"B"',
    '$a=INSTANCES LIMIT 2\nSHOW STRING($a,"Player")',
    '$a=INSTANCES LIMIT 1\nSHOW NUMBER($a)\nSHOW $a',
  ]) expect(read(bad), bad).toBeUndefined();
  expect(parseReportSlice(lead+readout,names,false)).toBeUndefined();
});

it('binds the selected set before COUNT or LENGTH without pairing a movie', () => {
  const selected = '$rowName=BUTTON NAME "code"\n$s=instances where row=$rowName and start time>1 limit -2,2';
  const readout = selected + '\n$t=length $s\nshow $t';
  expect(read(readout)).toMatchObject({
    query: {kind:'row', row:'Variable'},
    range: {kind:'limit', measure:'seconds', offset:-2, take:2},
  });
  expect(read('SHOW COUNT INSTANCES LIMIT 1')?.range).toMatchObject({measure:'count'});
  expect(read('SHOW LENGTH INSTANCES LIMIT 1')?.range).toMatchObject({measure:'seconds'});
  expect(parseReportSlice(readout, names, false)).toBeUndefined();
  for (const text of [
    readout + '\nSHOW $s', readout + '\nADD LABEL "tag"',
    selected + '\n$s=length $s\nshow $s',
    selected + '\n$ROWNAME=count $s\nshow $ROWNAME',
    selected + '\nshow length $other', selected.replace('$rowName and', '"A" and') + '\nshow count $s',
    'SHOW LENGTH INSTANCES LIMIT -1', 'SHOW LENGTH "tag" LIMIT 2',
    'SHOW LENGTH INSTANCES WHERE ROW=#"missing" LIMIT 2',
  ]) expect(read(text),text).toBeUndefined();
});

it('binds FROM title operands by role without re-parsing their contents', () => {
  const script = [
    '$x = BUTTON NAME "code"', "$y = #'tag'",
    '$n = COUNT $y FROM "One", "Two" WHERE ROW = $x',
    'IF ("One" OPEN, SHOW $n)',
  ].join('\n');
  expect(read(script)?.range).toEqual({
    kind: 'named', whenOpen:'One',
    request:{timelines:['One','Two'],row:'Variable',label:'Shot'},
  });
  expect(read('SHOW COUNT #"tag" FROM ALL TIMELINES WHERE ROW = #"code"')?.range)
    .toEqual({kind:'filteredAll',selection:{row:'Variable',label:'Shot'}});
  expect(read('SHOW COUNT INSTANCES FROM ALL TIMELINES WHERE ROW = #"code"')?.range)
    .toEqual({kind:'fromAll',row:'Variable'});
  for(const source of [
    script.replace('code','tag'),script.replace('tag','code'),
    script.replace('$x =','$n ='),script.replace('COUNT $y','COUNT "Unused"'),
    script.replace('SHOW $n','SHOW $N'),script+'\nEXIT',
    'SHOW COUNT #"tag" FROM #"code" WHERE ROW = "Unit"',
  ]) expect(read(source)).toBeUndefined();
  for (const row of ['','a"\nEXIT','a\nb','a" OR "b']) {
    expect(parseReportSlice(script,{...names,row:new Map([['code',row]])})).toBeUndefined();
  }
  expect(parseReportSlice(script,{...names,aliasIds:new Set(['tag'])})).toBeUndefined();
  expect(parseReportSlice(script,names,false)).toBeUndefined();
});

it('pairs a limited set with a row alias only when both outputs name that exact set', () => {
  const source = '$r=BUTTON NAME "code"\n$s=instances where row=$r and end time>3 limit -2,1\nSHOW COUNT $s\nSHOW $s';
  expect(read(source)).toMatchObject({
    query:{kind:'row',row:'Variable',times:[{field:'endTime',seconds:3}]},
    range:{kind:'limit',offset:-2,take:1},
  });
  expect(parseReportSlice(source,names,false)).toBeUndefined();
  expect(parseReportSlice(source,{...names,aliasIds:new Set()})).toBeUndefined();
  for (const text of [
    source.replace('code','tag'), source.replace('row=$r','row="A"'),
    source.replace('COUNT $s','COUNT $r'), source.replace('SHOW $s','SHOW $r'),
    source.replaceAll('$s','$R'), source+'\nPUSH BUTTON DOWN "code"',
    source.replace('$r=', '$unused=BUTTON NAME "code"\n$r='),
  ]) expect(read(text),text).toBeUndefined();
});
