import { expect, it } from 'vitest';
import { bindActivationLabels } from './activationLabel';

function single(script: string, id: string) {
  const result = bindActivationLabels(script, id, new Map(), new Map());
  if (result?.ok && result.value.length === 1) return result.value[0].label;
}

// Hudl Change Dynamic Button Name, Code button #1. This checks only its
// script, not the exclusive links in the complete workflow.
const sample = '$var100 = "Carlos"\nif (button #"who1" state = 1, ADD LABEL "WHO":$var100 with ID "C1")';

it('reads the documented self-state example, including the tracking ID', () => {
  expect(single(sample, 'who1')).toEqual({ group: 'WHO', name: 'Carlos', trackingId: 'C1' });
  expect(single("// example\r\n$value='左, 外'\r\nIF(BUTTON #'x' STATE=1,add label '位置' : $value WITH ID 't')", 'x'))
    .toEqual({ group: '位置', name: '左, 外', trackingId: 't' });
});

it('never extracts a partial operation or substitutes another code, value or tracking ID', () => {
  expect(single(sample, 'WHO1')).toBeUndefined();
  for (const script of [
    sample.replace('who1', 'other'), sample.replace('#', ''), sample.replace('= 1', '= 0'),
    sample.replace(':$var100', ':$var10'), sample.replace(':$var100', ':"Carlos"'),
    sample.replaceAll('var100', 'THIS_BUTTON'), sample.replace(' with ID "C1"', ''),
    sample.replace('C1', ''), sample.replace('WHO', '  '), sample.replace('Carlos', ''),
    sample.replace('Carlos', 'a'.repeat(4097)), sample + '\nUNKNOWN', sample + ' trailing',
    sample.replace('ADD LABEL', 'OTHER'), sample.replace('= 1', '= 1 OR button #"b" state=1'),
    sample + '\n' + sample, '\n'.repeat(128) + sample,
  ]) expect(single(script, 'who1')).toBeUndefined();
});

const fixture = [
  '$v = "Shot+Goal"', '$other = "Finish"',
  'IF (BUTTON #"event" STATE = 1 AND BUTTON #"result" STATE = 1, ADD LABEL "HOW":$v WITH ID "g1")',
  'IF (BUTTON #"result" STATE = 1, ADD LABEL $other WITH ID "g2")',
].join('\n');

const bind = (text: string, count = 1) =>
  bindActivationLabels(text, 'result', new Map([['event', 'stable4']]), new Map([['event', count]]));

it('keeps guards, independent tracking IDs and an ungrouped write in a single plan', () => {
  expect(bind(fixture)).toEqual({ ok: true, value: [
    { label: { group: 'HOW', name: 'Shot+Goal', trackingId: 'g1' },
      requires: [{ identifier: 'event', buttonId: 'stable4', recording: true }] },
    { label: { group: '', name: 'Finish', trackingId: 'g2' } },
  ] });
  expect(bind(fixture, 0)).toMatchObject({ ok: false, issue: { line: 3, code: 'missing-id' } });
  expect(bind(fixture, 2)).toMatchObject({ ok: false, issue: { line: 3, code: 'ambiguous-id' } });
});

it('rejects all writes together if even one condition or assignment is uncertain', () => {
  for (const source of [
    fixture.replace('g2', 'g1'), fixture.replace('AND', 'OR'),
    fixture.replace('event', 'result'), fixture.replaceAll('result', 'elsewhere'),
    fixture.replaceAll('STATE = 1', 'STATE = 0'), fixture.replace('#"event"', '"event"'),
    fixture.replace('HOW', ''), fixture.replace('$other =', '$v ='),
    fixture.replace('"Finish"', 'BUTTON #"event"'), fixture.replace('$v WITH', '$other WITH'),
    fixture.replace('$v WITH', '$other + $v WITH'), fixture + '\nUNSUPPORTED',
    '$unused = "extra"\n' + fixture, fixture.replace('g2', ''), fixture.replace('$other WITH', '$v WITH'),
    fixture + '\n' + Array.from({ length: 31 }, (_, i) =>
      'if (button #"result" state=1, ADD LABEL $v with id "m' + i + '")').join('\n'),
  ]) expect(bind(source)?.ok, source).not.toBe(true);
});

it('uses exact immutable STATE aliases and rejects shadowing, wrong operand types and unused declarations', () => {
  const aliases = '$self = BUTTON #"result" STATE\n$peer = BUTTON #"event" STATE\n' +
    fixture.replaceAll('BUTTON #"result" STATE', '$self').replaceAll('BUTTON #"event" STATE', '$peer');
  expect(bind(aliases)).toEqual(bind(fixture));
  for (const script of [
    aliases.replace('$peer = 1', '$v = 1'),
    aliases.replace(':$v WITH', ':$peer WITH'),
    '$self = "x"\n' + aliases,
    '$unused = BUTTON #"event" STATE\n' + aliases,
    aliases.replace('AND', 'OR'),
    aliases.replace('BUTTON #"event"', 'BUTTON "event"'),
    aliases.replace('STATE', 'STATE + 1'),
  ]) expect(bind(script)?.ok, script).not.toBe(true);
});

it('does not alias a state and its payload by case alone', () => {
  const mixed = '$s = BUTTON #"result" STATE\n$S = "Win"\nIF ($s = 1, ADD LABEL $S WITH ID "x")';
  expect(bind(mixed)?.ok).not.toBe(true);
  expect(bind(mixed.replaceAll('$S', '$score'))?.ok).toBe(true);
});

it('binds all peers including stopped codes, rejecting aliases of one endpoint and missing self', () => {
  const source = '$on = BUTTON #"event" STATE\n' +
    fixture.replace('BUTTON #"event" STATE = 1', '$on = 1 AND BUTTON "Other" STATE=0');
  const read = (script: string, other = 'control') =>
    bindActivationLabels(script, 'result', new Map([['event', 'stable4']]),
      new Map([['event', 1]]), undefined, {
        self: 'Done',
        controls: new Map([['Other', other]]),
        index: new Map([['Other', {}]]),
      });
  expect(read(source)).toMatchObject({ ok: true, value: [
    { requires: [
      { buttonId: 'stable4', identifier: 'event', recording: true },
      { buttonId: 'control', identifier: 'Other', byName: true, recording: false },
    ] },
    { label: { name: 'Finish' } },
  ] });
  expect(read(source, 'stable4')?.ok).not.toBe(true);
  for (const bad of [
    source.replace('Other', 'Absent'),
    source.replace('Other', 'Done'),
    source.replace('AND', 'OR'),
    source.replace('AND BUTTON #"result" STATE = 1', ''),
    source.replace('STATE=0', 'STATE=2'),
    source.replace('$on = 1', Array(32).fill('$on = 1').join(' AND ')),
  ]) expect(read(bad)?.ok).not.toBe(true);
});

it('checks interleaved grouped writes and their self feedback before granting any effect', () => {
  const source = [
    '$first = "Blue"',
    'if (button #"self" state = 1, ADD LABEL "Place":$first WITH ID "Zone 1")',
    '$other = "Wide"',
    'if (button #"self" state = 1, ADD LABEL "Width":$other WITH ID "Zone 2")',
    'if (button #"self" state = 1, SHOW $first)',
    'if (button #"self" state = 1, BUTTON COLOR #"blue")',
  ].join('\n');
  const read = (text:string) => bindActivationLabels(text, 'self', new Map(), new Map(), undefined, {
    controls:new Map(), index:new Map(), palette:id=>id==='blue'?'rgb(0, 0, 255)':undefined,
  });
  expect(read(source)).toEqual({ok:true,feedback:{output:'Blue',color:'rgb(0, 0, 255)'},value:[
    {label:{group:'Place',name:'Blue',trackingId:'Zone 1'}},
    {label:{group:'Width',name:'Wide',trackingId:'Zone 2'}},
  ]});
  for (const invalid of [
    source.replace('blue','missing'),
    source.replace('Zone 2','Zone 1'),
    source.replace('SHOW $first','SHOW $missing'),
    source.replace('state = 1, SHOW','state = 0, SHOW'),
    source.replace('$other =','$first ='),
    source+'\nUNKNOWN',
    source+'\nif (button #"self" state = 1, SHOW $other)',
  ]) expect(read(invalid)?.ok).not.toBe(true);
});

it('shares a tracker only between disjoint resolved activation conditions', () => {
  const source = [
    '$a="Left"', '$b="Right"', '$c="Neither"',
    'IF (BUTTON #"self" STATE=1 AND BUTTON #"A" STATE=1, ADD LABEL "Side":$a WITH ID "slot")',
    'IF (BUTTON #"self" STATE=1 AND BUTTON "Alpha" STATE=0 AND BUTTON #"B" STATE=1, ADD LABEL "Side":$b WITH ID "slot")',
    'IF (BUTTON #"self" STATE=1 AND BUTTON #"A" STATE=0 AND BUTTON #"B" STATE=0, ADD LABEL $c WITH ID "slot")',
  ];
  const read = (rows:string[]) => bindActivationLabels(rows.join('\n'), 'self',
    new Map([['A','one'],['B','two']]), new Map([['A',1],['B',1]]), undefined,
    {controls:new Map([['Alpha','one']]),index:new Map([['Alpha',{}]])});
  for (const rows of [source, [...source.slice(0,3), ...source.slice(3).reverse()]]) {
    const plan = read(rows);
    expect(plan?.ok && plan.value.map(r => r.label.trackingId)).toEqual(['slot','slot','slot']);
  }
  for (const bad of ['"Alpha" STATE=1', '#"missing" STATE=0', '#"B" STATE=0'])
    expect(read(source.map(row => row.replace('"Alpha" STATE=0',bad)))?.ok).not.toBe(true);
  expect(read(source.map(row => row.replace('AND BUTTON #"A" STATE=0 ','')))?.ok).not.toBe(true);
});

it('joins immutable text before a state-guarded write without interpreting its value', () => {
  const source = [
    '$start = BUTTON NAME "entry_1"',
    '$name = $start + " / " + @"display_2" + " (" + CODE ID "End" + ")"',
    '$on = BUTTON #"mark_3" STATE',
    'IF ($on=1 AND BUTTON #"peer_4" STATE=0, ADD LABEL "Result":$name WITH ID "r")',
    'IF ($on=1, ADD LABEL $start WITH ID "s")',
  ].join('\n');
  const read = (text: string) => bindActivationLabels(text, 'mark_3',
    new Map([['peer_4','peer']]), new Map([['peer_4',1]]), (kind, key, line) => {
      const table = new Map([
        ['button-name:entry_1','Start'],
        ['button-output:display_2','PUSH BUTTON UP'],
        ['code-id:End','end_5'],
      ]);
      const value = table.get(kind + ':' + key);
      return value ? {ok:true, value} : {ok:false, issue:{code:'missing-id', line, identifier:key}};
    });
  expect(read(source)).toEqual({ok:true, value:[
    {label:{group:'Result',name:'Start / PUSH BUTTON UP (end_5)',trackingId:'r'},
      requires:[{buttonId:'peer',identifier:'peer_4',recording:false}]},
    {label:{group:'',name:'Start',trackingId:'s'}},
  ]});
  expect(read(source.replace('display_2','display2'))).toEqual({
    ok:false, issue:{code:'missing-id',line:2,identifier:'display2'},
  });
  for (const expr of [
    '$missing', '$name', '$THIS_BUTTON', '$BUTTON_ID', '$START', '$on',
    '"x" + 1', '"x" +', 'UNKNOWN "x"', '"x" + "y" PUSH BUTTON UP',
    '"x" + "' + 'y'.repeat(4096) + '"',
  ]) {
    const changed = source.split('\n');
    changed[1] = '$name = ' + expr;
    expect(read(changed.join('\n'))?.ok).not.toBe(true);
  }
});
