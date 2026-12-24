// Run against the actual bundled offline CLI. Only synthetic data on stdin.
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const cli = process.argv[2];
assert.ok(cli, 'Provide the bundled audit CLI');
const marker = 'PRIVATE_FIXTURE_SENTINEL';
const payload = buttons => ({
  version: 4,
  layout: {
    id: marker, name: marker, canvasWidth: 400, canvasHeight: 300,
    nativeDraft: {
      format: 'sportscode-edit-only-v1', offsetX: 0, offsetY: 0,
      fallbackRefs: [], links: [], omittedWindowFields: [], omittedButtonFields: [],
      omittedScriptFields: [], omittedLinkFields: [],
    },
    buttons,
  },
});
const base = ref => ({ id: marker + ref, name: marker, x: 1, y: 1, width: 50, height: 30 });
const native = (ref, key, keyCode, kind = 0) => ({
  ...base(ref), type: 'native',
  nativeOrigin: {
    ref, kind, role: kind === 0 ? 'code' : kind === 1 ? 'label' : 'unsupported',
    secondaryName: marker,
    shortcut: { keys: key, unmodifiedKeys: key, keyCode, modifierFlags: 0 },
  },
});
const run = input => spawnSync(process.execPath, [cli], {
  input, timeout: 5000, encoding: 'utf8',
});
function audit(data) {
  const result = run(JSON.stringify(data));
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  assert.ok(!result.stdout.includes(marker));
  const report = JSON.parse(result.stdout);
  const sum = values => Object.values(values).reduce((a,b) => a + b, 0);
  assert.equal(report.appleDefaults, 1);
  assert.equal(report.buttons, data.layout.buttons.length);
  assert.equal(report.buttons, report.assignments + report.unassigned + report.unreadable + report.indeterminate);
  assert.equal(report.assignments, report.native + report.manual + report.copied);
  for (const mode of [report.code, report.label]) {
    assert.equal(sum(mode), report.assignments);
    assert.ok(Object.values(mode).every(Number.isSafeInteger));
  }
  return report;
}

test('counts archived, copied and manual assignments after product ownership rules', () => {
  const report = audit(payload([
    native(1, 'd', 2), native(2, 'd', 2, 1),
    native(3, 'c', 8), { ...base(4), type: 'action', copiedRecordingKey: 'C' },
    native(5, ' ', 49), native(6, 'g', 5, 1),
    { ...base(7), type: 'label', hotkey: 'Q' },
    { ...base(8), type: 'action', hotkey: 'q' },
    { ...base(9), type: 'action' },
  ]));
  assert.equal(report.code.duplicate, 4);
  assert.equal(report.code.localCopyPriority, 1);
  assert.equal(report.code.reserved, 1);
  assert.equal(report.code.archivedCandidate, 2);
  assert.equal(report.label.archivedCandidate, 1);
  assert.equal(report.label.otherMode, 1);
  assert.equal(report.duplicateArchivedAssignments, 4);
  assert.equal(report.uniqueArchivedChords, 4);
  assert.equal(report.uniqueManualAccelerators, 1);
});

test('separates blocked effects, unknown types, timing and dormant labels', () => {
  const unreadable = native(9, 'g', 5);
  delete unreadable.nativeOrigin.shortcut;
  unreadable.nativeOrigin.shortcutReadStatus = 'unreadable';
  const timed = native(8, 'k', 40);
  timed.nativeOrigin.sourceTiming = { lagEnabled: true, lagSeconds: 0 };
  const data = payload([
    { ...native(1, 'g', 5), scriptIdentifier: marker },
    { ...native(2, 'd', 2, 1), name: '', scriptSource:
      'IF (button #"' + marker + '" state = 1, RENAME "On")' },
    native(3, 'i', 34, 123), native(4, 'x', 65535),
    { ...native(5, 'q', 12), scriptSource: 'throw Error("' + marker + '")' },
    native(6, 'h', 4), native(7, 'j', 38), timed, unreadable,
  ]);
  data.layout.nativeDraft.links.push({ ref: 13, kind: 123, from: 6, to: 7, unresolved: false });
  const report = audit(data);
  for (const key of ['unknownType', 'unsupportedKey', 'waiting', 'script', 'timing'])
    assert.equal(report.code[key], 1);
  assert.equal(report.code.nativeLink, 2);
  assert.equal(report.unreadable, 1);
  assert.equal(report.label.otherMode, 1);
});

test('invalid documents never disclose values or stack traces', () => {
  for (const input of [marker, JSON.stringify({ version: 99, name: marker }),
    JSON.stringify(payload([native(1, 'g', 5), native(1, 'd', 2)]))]) {
    const result = run(input);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, 'STCW_AUDIT_REJECTED\n');
  }
});

test('separates the first blocked operand from later opaque state reads without printing identifiers', () => {
  const target = { ...native(1, 'k', 40), scriptIdentifier: 'target',
    scriptSource: [
      '$n="Pick " + #"' + marker + '" + "!"',
      'IF (BUTTON #"origin" STATE=1, RENAME $n)',
      'IF (BUTTON #"origin" STATE=1, BUTTON COLOR #"palette")',
    ].join('\n') };
  const data = payload([target, { ...native(2, 'd', 2), scriptIdentifier: 'origin' },
    { ...native(3, 's', 1, 1), scriptIdentifier: marker },
    { ...native(4, 'g', 5, 1), scriptIdentifier: 'palette' }]);
  const pending = audit(data).conditionalCodes;
  assert.equal(pending.parsedPairs, 1);
  assert.equal(pending.colorRead, 1);
  data.layout.nativeDraft.links.push({ref: 11, kind: 910, from: 2, to: 3, unresolved: false});
  const report = audit(data);
  assert.equal(report.code.script, 1);
  assert.deepEqual(report.conditionalCodes, {
    parsedPairs: 1, waiting: 0, blocked: 1, nameRead: 1, stateRead: 0,
    colorRead: 0, other: 0, linkedStateReads: 2, linkedStateSources: 1,
  });
  data.layout.buttons.push({
    ...native(5, 'x', 7), scriptIdentifier: 'other', scriptSource: target.scriptSource,
  });
  const both = audit(data).conditionalCodes;
  assert.equal(both.linkedStateReads, 4);
  assert.equal(both.linkedStateSources, 1);
});

test('reads two inert titles without guessing a role and isolates four blocked state operands', () => {
  const target = { ...native(1, 's', 1), scriptIdentifier: 'receiver',
    scriptSource: [
      '$x="On " + #"left" + "!"',
      '$y="On " + #"right" + "!"',
      '', 'IF (BUTTON #"alpha" STATE=1, RENAME $x)',
      'IF (BUTTON #"alpha" STATE=1, BUTTON COLOR #"gold")',
      '', 'IF (BUTTON #"beta" STATE=1, RENAME $y)',
      'IF (BUTTON #"beta" STATE=1, BUTTON COLOR #"blue")', '', '',
    ].join('\r\n') };
  const data = payload([target, { ...native(2, 'a', 0), scriptIdentifier: 'alpha' },
    { ...native(3, 'd', 2), scriptIdentifier: 'beta' }]);
  for (const [i, id] of ['left','right','gold','blue'].entries()) {
    const input = { ...native(i + 4, 'j', 38, 30 + i), scriptIdentifier:id };
    delete input.nativeOrigin.shortcut;
    if (!i) input.scriptSource='BUTTON COLOR (10,20,30,50)';
    if (i >= 2) {
      delete input.nativeOrigin.secondaryName;
      input.nativeOrigin.appearance = { fill: {r:0,g:0,b:1,a:1} };
    }
    data.layout.buttons.push(input);
  }
  const ok = audit(data);
  assert.equal(ok.conditionalCodes.waiting, 1);
  assert.equal(ok.conditionalCodes.blocked, 0);
  assert.equal(ok.unassigned, 4);
  data.layout.nativeDraft.links.push({ref: 20, from: 2, to: 3, kind: 77, unresolved:false});
  const off = audit(data);
  assert.equal(off.code.nativeLink, 2);
  assert.equal(off.code.script, 1);
  assert.deepEqual(off.conditionalCodes, {
    parsedPairs: 1, waiting: 0, blocked: 1, nameRead: 0, stateRead: 1,
    colorRead: 0, other: 0, linkedStateReads: 4, linkedStateSources: 2,
  });
});

test('counts dormant Lag separately from missing timing and unparsed window defaults', () => {
  const items = ['u', 'i', 'o', 'g', 'k'].map((key, i) => {
    const button = native(i + 1, key, [32, 34, 31, 5, 40][i]);
    button.nativeOrigin.sourceTiming = {
      customLeadEnabled: false, customLeadSeconds: 0, lagEnabled: false, lagSeconds: 1, lagReactive: true,
    };
    return button;
  });
  const data = payload(items);
  const report = audit(data);
  assert.equal(report.code.archivedCandidate, 5);
  assert.deepEqual(report.manualTiming, { dormantReactive: 5, unspecifiedLead: 5, inheritedLead: 0 });
  for (const lead of [0, .75]) {
    data.layout.nativeDraft.defaultLeadSeconds = lead;
    const inherited = audit(data);
    assert.equal(inherited.code.archivedCandidate, 5);
    assert.deepEqual(inherited.manualTiming, { dormantReactive: 5, unspecifiedLead: 0, inheritedLead: 5 });
  }
  delete data.layout.nativeDraft.defaultLeadSeconds;
  delete items[0].nativeOrigin.sourceTiming.lagEnabled;
  items[1].nativeOrigin.sourceTiming.customLeadEnabled = true;
  data.layout.nativeDraft.omittedWindowFields.push('m_defaultLeadTime');
  const blocked = audit(data);
  assert.equal(blocked.code.timing, 4);
  assert.equal(blocked.code.archivedCandidate, 1);
  assert.deepEqual(blocked.manualTiming, { dormantReactive: 1, unspecifiedLead: 0, inheritedLead: 0 });
});

test('reports only bounded storage and output categories, without naming an action', () => {
  const list = [undefined, 0, 1, 'unreadable', 987654].map((value,i) => {
    const button = native(i+1, 'c', 8, i === 4 ? 123456 : 3);
    button.nativeOrigin.actionTypeRaw = value;
    return button;
  });
  const { archiveButtons } = audit(payload(list));
  assert.deepEqual(archiveButtons.map(b => b.kind + '/' + b.action),
    ['3/0','3/1','3/absent','3/unreadable','other/other']);
  assert.ok(archiveButtons.every(b => b.total === 1 && b.archivedKeys === 1 && b.reportSelections === 0));
});

test('separates raw directions, repeated groups and key counts without disclosing identifiers', () => {
  const data = payload([native(1,'d',2),native(2,'c',8,1),native(3,'g',5),native(4,'s',1),native(5,'m',46,1)]);
  for (const i of [1,4]) data.layout.buttons[i].nativeOrigin.applyLabelBeforeDeactivations = true;
  const draft = data.layout.nativeDraft;
  draft.links = [[1,2,0],[1,2,1],[1,2,1],[3,1,2],[4,5,0]].map(([from,to,kind],i) =>
    ({ref: 10+i, from,to,kind,unresolved:false}));
  const { linkObservations: summary, code } = audit(data);
  assert.equal(code.nativeLink, 5);
  assert.equal(summary.document, 'noProfile');
  assert.deepEqual(summary.components, { '0+1+2':1, '0':1 });
  assert.deepEqual(summary.directions, {
    '0/code/label/before':2, '1/code/label/before':2, '2/code/code/-':1,
  });
  assert.equal(summary.multipleKindsOnPair,1);
  assert.equal(summary.repeatedEdges,1);
  assert.equal(summary.assignments['code/2/0+1/0+1+2'],1);
  assert.equal(Object.values(summary.assignments).reduce((a,b)=>a+b,0),code.nativeLink);
  draft.links.reverse();
  data.layout.buttons.reverse();
  assert.deepEqual(audit(data).linkObservations,summary);
  draft.links[1].kind = 987654;
  draft.links[2].unresolved = true;
  const update = audit(data);
  assert.ok(!JSON.stringify(update).includes('987654'));
  assert.equal(update.linkObservations.badEdges,1);
  assert.equal(update.code.nativeLink,5);
});

test('counts passive outputs without treating them as clips, keys or executable roles', () => {
  const data = payload([
    'SHOW COUNT INSTANCES WHERE ROW = "' + marker + '"',
    '$label="ok"\n$r="row"\n$n=count $label where row=$r\nshow $n',
    '$r="row"\n$n=count instances where row=$r\nshow $n',
  ].map((scriptSource, i) => {
    const button = native(i + 1, 's', 1, 96);
    delete button.nativeOrigin.shortcut;
    button.nativeOrigin.scriptRegularExpression = false;
    return { ...button, scriptSource };
  }));
  data.layout.nativeDraft.omittedScriptFields = ['script_regular_expression'];
  data.layout.nativeDraft.omittedButtonFields = ['m_actionType'];
  data.layout.nativeDraft.omittedWindowFields = ['m_windowOpacity'];
  const result = audit(data);
  assert.equal(result.passiveRowCounts, 3);
  assert.equal(result.assignments, 0);
  assert.equal(result.archiveButtons[0].reportSelections, 0);
  data.layout.nativeDraft.omittedButtonFields.push('m_hotkey');
  assert.equal(audit(data).passiveRowCounts, 0);
});
