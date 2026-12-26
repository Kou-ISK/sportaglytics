import {
  collectInstanceCounts,
  liveButtonCounts,
  matchesCount,
} from '../domain/instanceCounts';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { isCodingPanelWindowCommand } from '../../../../../types/ipc/codingPanelWindow';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import {
  isWindowValues,
  requestedValues,
} from '../../../../../shared/codeWindowScript/windowValues';
import {
  projectLinkedLabels,
  writerSignals,
} from '../domain/linkedLabelWindow';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from './codeWindowRuntimeFileGateway';

function open(name: string) {
  return makeNativeDraft(
    Buffer.from(
      readFileSync(
        'electron/src/sportscodeWindow/' + name + '.synthetic.b64',
        'utf8',
      ),
      'base64',
    ),
    name,
  ).layout;
}
function button(doc: CodeWindowLayout, id: string) {
  const found = doc.buttons.find((b) => b.scriptIdentifier === id);
  if (!found) throw Error(id);
  return found;
}
function reopen(doc: CodeWindowLayout) {
  const saved: unknown = JSON.parse(
    JSON.stringify(createCodeWindowFilePayload(doc)),
  );
  if (!isCodeWindowFilePayload(saved)) throw Error('invalid payload');
  return saved.layout;
}

it('reads an immutable open writer, including state, ID output and saved name, across independent restores', () => {
  const a = open('Play'),
    b = open('Review');
  const original = JSON.stringify([a, b]);
  for (const [writer, reader] of [
    [a, b],
    [reopen(a), reopen(b)],
  ]) {
    for (const on of [false, true, false, true]) {
      const active = on ? [button(writer, 'start').id] : [];
      const self = resolveRecordingLayout(writer, active);
      const view = projectLinkedLabels(writer, reader, active)!;
      const id = (key: string) => button(reader, key).id;
      expect(view.output.get(id('meter'))).toBe(on ? '1' : '0');
      expect(view.output.get(id('static'))).toBe('Entry');
      expect(view.output.get(id('caption'))).toBe('Drive');
      expect(view.unavailable.has(id('bad'))).toBe(true);
      expect(view.unavailable.has(id('read'))).toBe(true);
      expect(view.unavailable.has(id('guard'))).toBe(!on);
      expect(view.unavailable.has(id('other'))).toBe(!on);
      expect(self.waiting.has(button(writer, 'mark').id)).toBe(!on);
      if (on) {
        expect(button(self.layout!, 'mark').labelValue).toBe(
          'Local Fast phase',
        );
        expect(view.output.get(id('read'))).toBe('Fast phase');
        expect(button(view.layout!, 'other').labelValue).toBe(
          'Review Fast phase',
        );
        expect(button(view.layout!, 'guard').labelValue).toBe('Checked');
      } else expect(view.output.has(id('read'))).toBe(false);
    }
  }
  expect(JSON.stringify([a, b])).toBe(original);
});
it('does not infer an inactive state, accept a stale window, or follow a reverse or circular read', () => {
  const a = open('Play'),
    b = open('Review');
  const active = [button(a, 'start').id];
  const view = () => projectLinkedLabels(a, b, active);
  b.name = a.name;
  expect(view()).toBeUndefined();
  b.name = 'Review';
  a.name = 'elsewhere';
  expect(view()?.unavailable.size).toBe(b.buttons.length);
  a.name = 'Play';
  button(a, 'text').name = 'Drive';
  button(b, 'guard').scriptSource =
    'IF (BUTTON "Drive" STATE IN WINDOW "Play" = 0, RENAME "Wrong")';
  expect(view()?.unavailable.has(button(b, 'guard').id)).toBe(true);
  for (const bad of [
    'SHOW BUTTON "read" IN WINDOW "Review"',
    'SHOW @"relay"',
    'SHOW "value"\nUNKNOWN',
  ]) {
    button(a, 'relay').scriptSource = bad;
    expect(view()?.unavailable.has(button(b, 'other').id)).toBe(true);
  }
  button(b, 'read').scriptSource = 'SHOW @"other"';
  expect(view()?.unavailable.has(button(b, 'other').id)).toBe(true);
});
it('rejects duplicate and linked providers, invalid operands and additional effects', () => {
  for (const failure of [
    'duplicate',
    'link',
    'extra',
    'missing',
    'unsupported',
  ]) {
    const writer = open('Play'),
      reader = open('Review');
    const read = button(reader, 'read');
    if (failure === 'duplicate')
      button(writer, 'text').scriptIdentifier = 'relay';
    if (failure === 'link') {
      const link = open('state-text').nativeDraft!.links[0];
      link.to = button(writer, 'relay').nativeOrigin!.ref;
      writer.nativeDraft!.links.push(link);
    }
    if (failure === 'extra') read.scriptSource += '\nPUSH BUTTON DOWN';
    if (failure === 'missing')
      read.scriptSource = 'SHOW BUTTON "missing" IN WINDOW "Play"';
    if (failure === 'unsupported')
      read.scriptSource = 'SHOW BUTTON "relay" IN WINDOW "Play" + $other';
    const result = projectLinkedLabels(writer, reader, [
      button(writer, 'start').id,
    ])!;
    expect(result.unavailable.has(button(reader, 'other').id), failure).toBe(
      true,
    );
    expect(result.output.has(read.id)).toBe(false);
  }
});
it('requires a window token and a live batch for a linked press', () => {
  const command = {
    type: 'linked-label',
    batch: '12345678-1234-1234-1234-123456789012',
    token: 'abcdef12-1234-1234-1234-123456789012',
    buttonId: 'key',
  };
  expect(isCodingPanelWindowCommand(command)).toBe(true);
  for (const key of ['token', 'batch', 'buttonId'])
    expect(isCodingPanelWindowCommand({ ...command, [key]: '' })).toBe(false);
});

it('does not export a displayed static string from an indirectly linked or local anchor', () => {
  for (const issue of ['linked', 'local', 'assigned twice']) {
    const writer = open('Play');
    const reader = open('Review');
    const text = button(writer, 'text');
    const start = button(writer, 'start');
    text.scriptSource = 'SHOW #"start"';
    const read = button(reader, 'other');
    read.scriptSource = 'RENAME CODE "Total" IN WINDOW "Play"';
    const result = () => projectLinkedLabels(writer, reader, [])!;
    expect(result().unavailable.has(read.id)).toBe(false);
    if (issue === 'linked') {
      const edge = open('state-text').nativeDraft!.links[0];
      edge.to = start.nativeOrigin!.ref;
      writer.nativeDraft!.links.push(edge);
    } else if (issue === 'local') {
      start.type = 'action';
      delete start.nativeOrigin;
    } else text.scriptSource = '$a="once"\n$a="twice"\nSHOW $a';
    expect(result().unavailable.has(read.id), issue).toBe(true);
  }
});

it('binds one immutable multi-Code condition and label name/group in either activation order', () => {
  const writer = reopen(open('Play')),
    reader = reopen(open('Review'));
  const phase = button(reader, 'phase'),
    group = button(reader, 'group');
  const view = (...active: string[]) =>
    projectLinkedLabels(
      writer,
      reader,
      active.map((id) => button(writer, id).id),
    )!;
  for (const order of [
    ['start', 'break'],
    ['break', 'start'],
  ]) {
    const inactive = view(...order);
    expect(inactive.unavailable.has(phase.id)).toBe(true);
    expect(inactive.waiting.has(phase.id)).toBe(true);
    const ready = view('start');
    expect(ready.unavailable.has(phase.id)).toBe(false);
    expect(button(ready.layout!, 'phase')).toMatchObject({
      name: 'Context',
      labelValue: 'Drive Fast phase',
    });
    expect(button(ready.layout!, 'group')).toMatchObject({
      name: 'Drive',
      labelValue: 'Noted',
    });
    expect(ready.unavailable.has(group.id)).toBe(false);
    expect(view().unavailable.has(phase.id)).toBe(true);
  }
  const or =
    '$ref = BUTTON "Timeout" STATE IN WINDOW "Play"\nIF (BUTTON "Drive" STATE IN WINDOW "Play"=1 OR $ref=1, RENAME "OK")';
  phase.scriptSource = or;
  for (const key of ['start', 'break'])
    expect(view(key).unavailable.has(phase.id)).toBe(false);
  for (const invalid of [
    or.replace('Timeout', 'Absent'),
    or.replace('Timeout', 'Drive'),
    or.replace('Play', 'Another'),
    or.replace('$ref=1', '$ref=1 AND $ref=0'),
    or + '\nPUSH BUTTON DOWN',
    or.replace('=1 OR', '=2 OR'),
    or.replace('$ref=1', '$unknown=1'),
  ]) {
    phase.scriptSource = invalid;
    expect(view('start').unavailable.has(phase.id), invalid).toBe(true);
  }
  phase.scriptSource = or;
  const unknown = open('state-text').nativeDraft!.links[0];
  unknown.to = button(writer, 'break').nativeOrigin!.ref;
  writer.nativeDraft!.links.push(unknown);
  expect(view('start').unavailable.has(phase.id)).toBe(true);
});

it('matches OR once per finished interval and propagates count only to direct SHOW on a live document', () => {
  const writer = reopen(open('Play')),
    reader = reopen(open('Review'));
  const score = button(writer, 'score'),
    evidence = button(writer, 'selection');
  const first = {
    actionName: 'Drive',
    labels: [
      { group: 'State', name: 'Checked' },
      { group: 'Remote', name: 'Review Fast phase' },
    ],
  };
  const second = {
    actionName: 'Drive',
    labels: [{ group: 'State', name: 'Checked' }],
  };
  const other = { ...first, actionName: 'Timeout' };
  const scripted = resolveRecordingLayout(writer, []);
  expect(scripted.unavailable.has(evidence.id)).toBe(true);
  expect(scripted.unavailable.has(score.id)).toBe(false);
  const read = (values: { buttonId: string; count: number }[]) =>
    projectLinkedLabels(writer, reader, [], [], values)!;
  for (const rows of [[], [first, other], [second, other, first], [other]]) {
    const totals = collectInstanceCounts(
      scripted,
      rows,
      { team1Name: '', team2Name: '' },
      true,
    );
    const view = read(totals);
    const expected = rows.filter((row) => row !== other);
    for (const entry of [score, evidence]) {
      const result = totals.find((r) => r.buttonId === entry.id)!;
      expect(result.count).toBe(expected.length);
      expect(rows.filter((r) => matchesCount(r, result))).toEqual(expected);
    }
    for (const id of ['viaId', 'total']) {
      const key = button(reader, id).id;
      expect(view.output.get(key)).toBe(String(expected.length));
      expect(view.unavailable.has(key)).toBe(true);
    }
  }
  const total = button(reader, 'total'),
    subject = button(reader, 'viaId');
  const valid = { buttonId: score.id, count: 1 };
  for (const invalid of [
    [],
    [valid, valid],
    [{ ...valid, count: -1 }],
    [{ ...valid, count: 1.1 }],
  ])
    expect(read(invalid).output.has(total.id)).toBe(false);
  for (const invalid of [
    'RENAME @"total"',
    'RENAME BUTTON "score" IN WINDOW "Play"',
    'SHOW @"total"',
    'SHOW CODE "Score" IN WINDOW "Play" + " goals"',
  ]) {
    subject.scriptSource = invalid;
    const view = read([valid]);
    expect(view.unavailable.has(subject.id)).toBe(true);
    expect(view.output.has(subject.id)).toBe(false);
  }
  button(writer, 'player1').scriptIdentifier = 'player2';
  expect(read([valid]).output.has(total.id)).toBe(false);
});

it('rejects mixed local and native anchors in the same COUNT even through a direct ID', () => {
  const writer = open('Play');
  const score = button(writer, 'score');
  const selection = button(writer, 'selection');
  const record = button(writer, 'start');
  const tag = button(writer, 'player1');
  writer.buttons.push(
    {
      ...tag,
      type: 'label',
      id: 'local-tag',
      name: 'Group',
      labelValue: 'Checked',
      nativeOrigin: undefined,
      scriptIdentifier: 'extra',
    },
    {
      ...record,
      type: 'action',
      id: 'local-action',
      name: 'Drive',
      nativeOrigin: undefined,
      scriptIdentifier: 'localrow',
    },
  );
  for (const expression of [
    '$a OR #"extra" WHERE ROW = "Drive"',
    '$a WHERE ROW = #"localrow"',
    '$a OR #"extra" WHERE ROW = #"localrow"',
  ]) {
    const prefix = '$a = #"player1"\n';
    score.scriptSource = prefix + 'SHOW COUNT ' + expression;
    selection.scriptSource =
      prefix + '$clips = ' + expression + '\nSHOW COUNT $clips\nSHOW $clips';
    const result = resolveRecordingLayout(writer, []);
    expect(result.unavailable.has(score.id), expression).toBe(true);
    expect(result.reportOnly?.has(selection.id)).toBe(false);
  }
});

it('projects only the requested scalars from two independent keyed archives and their working copies', () => {
  const play = open('Play'),
    second = { ...open('Play'), name: 'Assist' },
    joint = open('Joint');
  const raw = JSON.stringify([play, second, joint]);
  for (const [a, b, reader] of [
    [play, second, joint],
    [play, second, joint].map(reopen),
  ]) {
    const id = (key: string) => button(reader, key).id;
    const drive = (doc: CodeWindowLayout, on: boolean) =>
      on ? [button(doc, 'start').id] : [];
    for (const [first, other] of [
      [true, false],
      [false, true],
      [true, true],
      [false, false],
    ]) {
      const signals = writerSignals(
        b,
        drive(b, other),
        [],
        [{ buttonId: button(b, 'score').id, count: 9 }],
      )!;
      const ref = requestedValues(reader.buttons, signals)!;
      expect(isWindowValues(ref)).toBe(true);
      expect(ref.entries).toHaveLength(5);
      const view = projectLinkedLabels(
        a,
        reader,
        drive(a, first),
        [],
        [{ buttonId: button(a, 'score').id, count: 2 }],
        structuredClone(ref),
      )!;
      expect(view.output.get(id('reference'))).toBe('start');
      expect(view.output.get(id('monitor'))).toBe('9');
      expect(view.output.get(id('total'))).toBe('2');
      expect(view.output.get(id('meter'))).toBe(first ? '1' : '0');
      expect(view.output.get(id('idle'))).toBe(other ? '1' : '0');
      expect(view.unavailable.has(id('reference'))).toBe(true);
      expect(view.unavailable.has(id('dual'))).toBe(!(first && other));
      if (first && other)
        expect(button(view.layout!, 'dual')).toMatchObject({
          name: 'Timeout',
          labelValue: 'Both Fast phase',
        });
    }
  }
  expect(JSON.stringify([play, second, joint])).toBe(raw);
});

it('never interprets a missing or duplicate state as stopped, or sends an ambiguous ID, raw edge or invalid scalar', () => {
  const a = open('Play'),
    b = { ...open('Play'), name: 'Assist' },
    reader = open('Joint');
  const dual = button(reader, 'dual');
  dual.scriptSource =
    'IF (BUTTON "Drive" STATE IN WINDOW "Play"=1 OR BUTTON "Drive" STATE IN WINDOW "Assist"=0, RENAME "Allowed")';
  const view = () =>
    projectLinkedLabels(
      a,
      reader,
      [button(a, 'start').id],
      [],
      [],
      requestedValues(reader.buttons, writerSignals(b, [])!),
    )!;
  expect(view().unavailable.has(dual.id)).toBe(false);
  b.name = 'Play';
  expect(view()).toBeUndefined();
  b.name = 'Assist';
  button(b, 'break').name = 'Drive';
  expect(view().unavailable.has(dual.id)).toBe(true);
  expect(view().output.has(button(reader, 'reference').id)).toBe(false);
  button(b, 'break').name = 'Timeout';
  const duplicate = button(b, 'break');
  duplicate.scriptIdentifier = 'start';
  expect(view().unavailable.has(dual.id)).toBe(true);
  duplicate.scriptIdentifier = 'break';
  const edge = open('state-text').nativeDraft!.links[0];
  edge.to = button(b, 'start').nativeOrigin!.ref;
  b.nativeDraft!.links.push(edge);
  expect(view().unavailable.has(dual.id)).toBe(true);
  expect(view().output.has(button(reader, 'reference').id)).toBe(false);
  const entry = { field: 'state', key: 'Drive', value: '0' };
  for (const entries of [
    [entry, entry],
    [{ ...entry, value: 0 }],
    [{ ...entry, value: null }],
    [{ ...entry, field: 'script' }],
    [{ ...entry, key: '\n' }],
  ]) {
    expect(isWindowValues({ name: 'Assist', entries })).toBe(false);
  }
});

it('restores separate label and scene totals, relays occurrences and changes only the output color', () => {
  const writer = reopen(open('Play')),
    reader = reopen(open('Joint'));
  const before = JSON.stringify([writer, reader]);
  const checked = {
    actionName: 'Drive',
    labels: [
      { group: 'State', name: 'Checked' },
      { group: 'Timeout', name: 'Both Fast phase' },
    ],
  };
  const missed = {
    actionName: 'Drive',
    labels: [{ group: 'State', name: 'Absent' }],
  };
  for (const rows of [[], [checked], [checked, missed], [missed]]) {
    const results = collectInstanceCounts(
      resolveRecordingLayout(writer, []),
      rows,
      { team1Name: '', team2Name: '' },
      true,
    );
    const find = (key: string) =>
      results.find((r) => r.buttonId === button(writer, key).id);
    const hits = Number(rows.includes(checked));
    const other = Number(rows.includes(missed));
    expect(find('confirmed')?.count).toBe(hits);
    expect(find('difference')).toMatchObject({
      count: hits,
      comparison: { name: 'Absent', count: other },
      outputColor: hits > other ? '#00ff00' : '#ff0000',
    });
    expect(find('tags')).toMatchObject({
      count: rows.length,
      occurrences: 2 * hits + other,
    });
    const view = projectLinkedLabels(
      writer,
      reader,
      [],
      [],
      liveButtonCounts(results),
    )!;
    expect(view.output.get(button(reader, 'tagsRelay').id)).toBe(
      String(2 * hits + other),
    );
  }
  expect(JSON.stringify([writer, reader])).toBe(before);
});

it('reads both outputs independently, discards a retired peer and does not export a combined writer as a relay', () => {
  const a = open('Play'),
    b = { ...open('Play'), name: 'Assist' },
    reader = open('Joint');
  const dual = button(reader, 'dual');
  const label = button(reader, 'other');
  label.scriptSource = 'RENAME @"dual"';
  const view = (peer?: CodeWindowLayout) =>
    projectLinkedLabels(
      reopen(a),
      reopen(reader),
      [button(a, 'start').id],
      [],
      [],
      peer &&
        requestedValues(
          reader.buttons,
          writerSignals(reopen(peer), [button(peer, 'start').id])!,
        ),
    )!;
  const project = (value: string) => {
    const source = button(b, 'flow');
    source.scriptSource = source.scriptSource!.replace(
      /\$title="[^"]+"/,
      '$title="' + value + '"',
    );
    const model = view(b);
    expect(model.output.get(dual.id)).toBe('Fast phase / ' + value + ' phase');
    expect(button(model.layout!, 'dual')).toMatchObject({
      name: 'Timeout',
      labelValue: 'Both ' + value + ' phase',
      showScriptOutput: true,
    });
    expect(model.unavailable.has(label.id)).toBe(true);
  };
  project('One');
  expect(view().unavailable.has(dual.id)).toBe(true);
  expect(view().output.has(dual.id)).toBe(false);
  project('Two');
  const original = dual.scriptSource!;
  for (const extra of ['\nSHOW "second"', '\nUNKNOWN', '\nRENAME "new"']) {
    dual.scriptSource = original + extra;
    expect(view(b).unavailable.has(dual.id)).toBe(true);
  }
  dual.scriptSource = original.replace('CODE "Result"', 'CODE "unknown"');
  expect(view(b).unavailable.has(dual.id)).toBe(true);
  dual.scriptSource = original.replace('CODE "Result"', 'CODE "Score"');
  expect(view(b).unavailable.has(dual.id)).toBe(true);
  dual.scriptSource = original.replace(
    'CODE "Result" IN WINDOW "Play"',
    '@"static"',
  );
  expect(view(b).output.get(dual.id)).toBe('Entry / Two phase');
  button(reader, 'static').scriptSource = 'SHOW "Local"';
  expect(view(b).output.get(dual.id)).toBe('Local / Two phase');
});

it('does not record a shadowed built-in ID from a linked terminal, its state alias or a static source', () => {
  for (const key of ['$BUTTON_ID', '$button_id', '$This_Button']) {
    const writer = open('Play'),
      reader = open('Joint');
    const terminal = button(reader, 'dual');
    const active = [button(writer, 'start').id];
    for (const program of [
      key +
        '="Wrong"\nIF(BUTTON "Drive" STATE IN WINDOW "Play"=1,RENAME ' +
        key +
        ')\nSHOW ' +
        key,
      key +
        '=BUTTON "Drive" STATE IN WINDOW "Play"\nIF(' +
        key +
        '=1, RENAME "Wrong")',
    ]) {
      terminal.scriptSource = program;
      const projection = projectLinkedLabels(writer, reader, active)!;
      expect(projection.unavailable.has(terminal.id)).toBe(true);
      expect(projection.output.has(terminal.id)).toBe(false);
    }
    button(writer, 'text').scriptSource = key + '="Wrong"\nSHOW ' + key;
    terminal.scriptSource =
      'IF(BUTTON "Drive" STATE IN WINDOW "Play"=1,RENAME BUTTON "text" IN WINDOW "Play")';
    expect(
      projectLinkedLabels(writer, reader, active)!.unavailable.has(terminal.id),
    ).toBe(true);
    button(writer, 'text').scriptSource =
      key + '=BUTTON #"start" STATE\nIF(' + key + '=1,RENAME "Wrong")';
    expect(
      resolveRecordingLayout(writer, active).unavailable.has(
        button(writer, 'text').id,
      ),
    ).toBe(true);
  }
});

it('resolves mutually exclusive window rows with exact scope and validates unselected dependencies', () => {
  const first = open('Play'),
    second = { ...open('Play'), name: 'Assist' },
    reader = open('Joint');
  const item = button(reader, 'group');
  const script = [
    '$a=BUTTON "Drive" STATE IN WINDOW "Play"',
    '$b=BUTTON "Drive" STATE IN WINDOW "Assist"',
    'IF ($a=1 AND $b=1, RENAME "Both")',
    'IF ($a=1 AND $b=0, RENAME "First")',
    'IF ($b=1, RENAME GROUP BUTTON NAME "start" IN WINDOW "Assist")',
    'IF ($b=0, RENAME GROUP BUTTON NAME "break" IN WINDOW "Play")',
    'IF ($a=1 AND $b=0, SHOW "Solo")',
    'IF ($a=1 AND $b=1, SHOW "Joint")',
  ].join('\n');
  item.scriptSource = script;
  const view = (a: boolean, b: boolean, connected = true) =>
    projectLinkedLabels(
      reopen(first),
      reopen(reader),
      a ? [button(first, 'start').id] : [],
      [],
      [],
      connected
        ? requestedValues(
            reader.buttons,
            writerSignals(second, b ? [button(second, 'start').id] : [])!,
          )
        : undefined,
    )!;
  for (const active of [false, true, false]) {
    const v = view(true, active);
    expect(button(v.layout!, 'group')).toMatchObject({
      name: active ? 'Drive' : 'Timeout',
      labelValue: active ? 'Both' : 'First',
    });
    expect(v.output.get(item.id)).toBe(active ? 'Joint' : 'Solo');
    expect(view(false, active).unavailable.has(item.id)).toBe(true);
    expect(view(true, active, false).unavailable.has(item.id)).toBe(true);
  }
  for (const bad of [
    script.replace('$b=0, RENAME GROUP', '$a=0, RENAME GROUP'),
    script.replace('$b=0, RENAME "First"', '$b=1, RENAME "First"'),
    script.replace('$a=1 AND $b=0, SHOW', '$a=1 OR $b=0, SHOW'),
    script.replace('NAME "break"', 'NAME "missing"'),
    script + '\nSHOW "again"',
  ]) {
    item.scriptSource = bad;
    expect(view(true, true).unavailable.has(item.id), bad).toBe(true);
  }
});

it('keeps repeated window writes blocked for older local STCW documents', () => {
  const writer = open('Play'),
    reader = open('Review');
  const start = button(writer, 'start'),
    mark = button(reader, 'group');
  delete writer.nativeDraft;
  delete reader.nativeDraft;
  writer.buttons = [{ ...start, type: 'action', nativeOrigin: undefined }];
  const label = {
    ...mark,
    type: 'label' as const,
    nativeOrigin: undefined,
    labelValue: 'Test',
    scriptSource: 'IF (BUTTON "Drive" STATE IN WINDOW "Play"=1, RENAME "On")',
  };
  reader.buttons = [label];
  const view = () => projectLinkedLabels(writer, reader, [start.id])!;
  expect(view().unavailable.has(mark.id)).toBe(false);
  label.scriptSource +=
    '\nIF (BUTTON "Drive" STATE IN WINDOW "Play"=0, RENAME "Off")';
  expect(view().unavailable.has(mark.id)).toBe(true);
});

it('reopens two-way text, group and paint expressions as a single scoped label and never substitutes a stale title', () => {
  const writer = reopen(open('Play'));
  const peer = { ...reopen(open('Play')), name: 'Assist' };
  const reader = open('Joint');
  const target = button(reader, 'group');
  const expr = [
    '$live=BUTTON "Drive" STATE IN WINDOW "Play"',
    '$phase=BUTTON "Drive" STATE IN WINDOW "Assist"',
    'IF ($live=1, RENAME "First, " + CODE ID "Drive" IN WINDOW "Assist", RENAME "Rest")',
    'IF ($phase=1, RENAME GROUP BUTTON NAME "start" IN WINDOW "Play", RENAME GROUP BUTTON NAME "break" IN WINDOW "Assist")',
    'IF ($live=1 OR $phase=1, SHOW "Active", SHOW "Idle")',
    'IF ($live=1 AND $phase=1, OUTPUT COLOR (0,100,0), OUTPUT COLOR (100,0,0))',
  ].join('\n');
  target.scriptSource = expr;
  const view = (a:boolean,b:boolean, connected = true) => projectLinkedLabels(
    writer,reopen(reader),a?[button(writer,'start').id]:[],[],[],
    connected ? requestedValues(reader.buttons, writerSignals(peer,b?[button(peer,'start').id]:[])!) : undefined,
  )!;
  for(const a of [false,true]) for(const b of [true,false]){
    const v = view(a,b);
    expect(v.unavailable.has(target.id)).toBe(false);
    expect(button(v.layout!,'group')).toMatchObject({name:b?'Drive':'Timeout',labelValue:a?'First, start':'Rest'});
    expect(v.output.get(target.id)).toBe(a||b?'Active':'Idle');
    expect(v.statuses.get(target.id)).toMatchObject({status:'resolved',effects:{presentation:{outputColor:a&&b?'rgb(0, 255, 0)':'rgb(255, 0, 0)'}}});
    expect(view(a,b,false).unavailable.has(target.id)).toBe(true);
  }
  target.scriptSource = expr.replace('IF ($phase=1','IF (NOT ($phase=0)');
  expect(button(view(true,true).layout!,'group').name).toBe('Drive');
  expect(button(view(true,false).layout!,'group').name).toBe('Timeout');
  expect(view(true,true,false).unavailable.has(target.id)).toBe(true);
  for(const bad of [
    expr.replace('NAME "break"', 'NAME "absent"'),
    expr.replace('RENAME "Rest"', 'SHOW "Rest"'),
    expr.replace('100,0,0','101,0,0'),
    expr.replace('IF ($phase=1','IF (NOT ($phase=0 OR $live=0)'),
    expr+'\nIF ($live=1, SHOW "Conflict")',
    expr+'\nIF ($live=1, OUTPUT COLOR (0,0,100))',
  ]){
    target.scriptSource=bad;
    expect(view(true,true).unavailable.has(target.id),bad).toBe(true);
    expect(view(true,true).output.has(target.id)).toBe(false);
  }
});

it('lets an explicit STCW label negate an external state without treating a disconnected writer as off', () => {
  const writer=open('Play'), reader=open('Review');
  const start=button(writer,'start'), label=button(reader,'group');
  delete writer.nativeDraft;
  delete reader.nativeDraft;
  writer.buttons=[{...start,type:'action',nativeOrigin:undefined}];
  const peer={...writer,name:'Team'};
  reader.buttons=[{...label,type:'label',nativeOrigin:undefined,labelValue:'Stored',scriptSource:[
    '$held=BUTTON "Drive" STATE IN WINDOW "Team"',
    'IF(NOT ($held=1),RENAME "Off",RENAME "On")',
    'IF(NOT ($held=0),SHOW "Recording",SHOW "Ready")',
    'IF(NOT ($held=0),OUTPUT COLOR(10,20,30),OUTPUT COLOR(0,0,0))',
  ].join('\n')}];
  const read=(active?:boolean)=>projectLinkedLabels(writer,reader,[start.id],[],[],
    active===undefined?undefined:requestedValues(reader.buttons,writerSignals(peer,active?[start.id]:[])!))!;
  for(const active of [false,true,false]){
    expect(read(active).layout!.buttons[0].labelValue).toBe(active?'On':'Off');
    expect(read(active).output.get(label.id)).toBe(active?'Recording':'Ready');
  }
  expect(read().unavailable.has(label.id)).toBe(true);
  expect(read().output.has(label.id)).toBe(false);
});
