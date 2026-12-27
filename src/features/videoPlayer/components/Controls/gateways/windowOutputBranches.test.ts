import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { requestedValues } from '../../../../../shared/codeWindowScript/windowValues';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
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
function item(doc: CodeWindowLayout, key: string) {
  const b = doc.buttons.find((b) => b.scriptIdentifier === key);
  if (!b) throw Error(key);
  return b;
}
function restore(layout: CodeWindowLayout) {
  const data: unknown = JSON.parse(
    JSON.stringify(createCodeWindowFilePayload(layout)),
  );
  if (!isCodeWindowFilePayload(data)) throw Error('invalid working copy');
  return data.layout;
}

function inputs() {
  const play = open('Play'),
    other = { ...open('Play'), name: 'Assist' },
    reader = open('Joint');
  function run(active: boolean, second: boolean, connected = true, n = 7) {
    const peer = writerSignals(
      other,
      second ? [item(other, 'start').id] : [],
      [],
      [{ buttonId: item(other, 'score').id, count: n }],
    )!;
    return projectLinkedLabels(
      restore(play),
      restore(reader),
      active ? [item(play, 'start').id] : [],
      [],
      [{ buttonId: item(play, 'tags').id, count: 0 }],
      connected ? requestedValues(reader.buttons, peer) : undefined,
    )!;
  }
  return { reader, run };
}

it('keeps an inactive exit, a real zero count and a disconnected reader distinct after reopening', () => {
  const { reader, run } = inputs();
  const total = item(reader, 'conditionalCount').id;
  const label = item(reader, 'contextLabel').id;
  const before = JSON.stringify(reader);
  for (const active of [false, true, false])
    for (const peer of [true, false]) {
      const view = run(active, peer);
      expect(view.output.get(total)).toBe(
        active ? (peer ? '0' : '7') : undefined,
      );
      expect(view.unavailable.has(total)).toBe(true);
      expect(view.output.get(label)).toBe(
        active ? (peer ? 'Joint' : 'Single') : undefined,
      );
      expect(view.unavailable.has(label)).toBe(!active);
      if (active) {
        expect(item(view.layout!, 'contextLabel')).toMatchObject({
          name: 'Drive',
          labelValue: peer ? 'Pair' : 'Solo',
        });
        expect(view.statuses.get(total)).toMatchObject({
          status: 'resolved',
          effects: {
            presentation: {
              outputColor: peer ? 'rgb(0, 255, 0)' : 'rgb(255, 0, 0)',
            },
          },
        });
      }
      const gone = run(active, peer, false);
      expect(gone.output.has(total)).toBe(false);
      expect(gone.unavailable.has(label)).toBe(true);
    }
  expect(JSON.stringify(reader)).toBe(before);
});

it('refuses conflicting writes, invalid unused inputs and count-to-label coercion', () => {
  const { reader, run } = inputs();
  const counter = item(reader, 'conditionalCount');
  const original = counter.scriptSource!;
  expect(run(true, true, true, -1).output.has(counter.id)).toBe(false);
  for (const script of [
    original.replace('"Score"', '"Missing"'),
    original.replace('$assist=0 OR $main=0', '$assist=0 OR $main=1'),
    original.replace('SHOW $total', 'RENAME $total'),
    original.replace('SHOW $total', 'SHOW $total + " goals"'),
    original + '\nIF ($assist=1, EXIT)',
    original + '\nRENAME "Stored"',
    original + '\nSHOW $total',
    original + '\nUNKNOWN',
  ]) {
    counter.scriptSource = script;
    const view = run(true, true);
    expect(view.output.has(counter.id), script).toBe(false);
    expect(view.unavailable.has(counter.id)).toBe(true);
  }
  counter.scriptSource = original;
  const label = item(reader, 'contextLabel');
  const initial = label.scriptSource!;
  for (const text of [
    initial.replace('OR $main=0', 'OR $main=1'),
    initial.replace('RENAME "Solo"', 'RENAME @"conditionalCount"'),
    initial + '\nIF ($main=0, EXIT)',
  ]) {
    label.scriptSource = text;
    const view = run(true, true);
    expect(view.unavailable.has(label.id), text).toBe(true);
    expect(view.output.has(label.id)).toBe(false);
  }
});

it('joins two validated local relays without letting the hidden branch consume itself', () => {
  const { reader, run } = inputs();
  const label = item(reader, 'contextLabel');
  label.scriptSource =
    'IF (BUTTON "Drive" STATE IN WINDOW "Play"=1,RENAME @"static" + " " + @"caption",RENAME "Other")';
  expect(item(run(true, true).layout!, 'contextLabel').labelValue).toBe(
    'Entry Drive',
  );
  label.scriptSource = label.scriptSource.replace('"Other"', '@"contextLabel"');
  expect(run(true, true).unavailable.has(label.id)).toBe(true);
});

it('binds two-arm IF data before rendering a linked label, its group, and a read-only count', () => {
  const { reader, run } = inputs();
  const label = item(reader, 'contextLabel');
  const counter = item(reader, 'conditionalCount');
  const prefix = [
    '$main=BUTTON "Drive" STATE IN WINDOW "Play"',
    '$peer=BUTTON "Drive" STATE IN WINDOW "Assist"',
  ];
  label.scriptSource = [...prefix,
    'IF ($main=1 AND NOT ($peer=0), $v="Together", $v="Single")',
    'IF ($main=1, $group=BUTTON NAME "start" IN WINDOW "Play", $group="Off")',
    'RENAME $v', 'RENAME GROUP $group', 'SHOW "Mode: " + $v',
  ].join('\n');
  counter.scriptSource = [...prefix,
    'IF ($main=1 OR $peer=1, $n=BUTTON "tags" IN WINDOW "Play", $n=CODE "Score" IN WINDOW "Assist")',
    'SHOW $n',
    'IF ($main=1, OUTPUT COLOR (0,100,0), OUTPUT COLOR (100,0,0))',
  ].join('\n');
  const before = JSON.stringify(reader);
  for (const active of [true,false]) for (const second of [false,true]) {
    const projected = run(active,second);
    const name = active && second ? 'Together' : 'Single';
    expect(projected.unavailable.has(label.id)).toBe(false);
    expect(item(projected.layout!, 'contextLabel')).toMatchObject({
      name: active ? 'Drive' : 'Off', labelValue: name,
    });
    expect(projected.output.get(label.id)).toBe('Mode: ' + name);
    expect(projected.unavailable.has(counter.id)).toBe(true);
    expect(projected.output.get(counter.id)).toBe(active || second ? '0' : '7');
    expect(projected.statuses.get(counter.id)).toMatchObject({effects:{
      presentation:{outputColor:active ? 'rgb(0, 255, 0)' : 'rgb(255, 0, 0)'},
    }});
    const closed = run(active, second, false);
    expect(closed.output.has(counter.id)).toBe(false);
    expect(closed.unavailable.has(label.id)).toBe(true);
  }
  expect(JSON.stringify(reader)).toBe(before);
});

it('never authorizes a partial choice, a dynamic state alias, a cycle, or an unreadable inactive operand', () => {
  const { reader, run } = inputs();
  const label = item(reader, 'contextLabel');
  const prefix = 'IF (BUTTON "Drive" STATE IN WINDOW "Play"=1, $x="Good"';
  for (const suffix of [
    ')', ', $X="Other")', ', $y="Other")', ', SHOW "Other")',
    ', $x=BUTTON NAME "unknown" IN WINDOW "Assist")',
    ', $x=BUTTON "Drive" STATE IN WINDOW "Assist")',
    ', $x=@"contextLabel")', ', $x=$x)', ', $x="Other")\n$x="Again"',
  ]) {
    label.scriptSource = prefix + suffix + '\nRENAME $x';
    const projected = run(true,true);
    expect(projected.unavailable.has(label.id), suffix).toBe(true);
    expect(projected.output.has(label.id)).toBe(false);
  }
  const count = item(reader, 'conditionalCount');
  count.scriptSource = [
    'IF (BUTTON "Drive" STATE IN WINDOW "Play"=1, $n=BUTTON "tags" IN WINDOW "Play", $n=CODE "Missing" IN WINDOW "Assist")',
    'SHOW $n',
  ].join('\n');
  expect(run(true, true).output.has(count.id)).toBe(false);
});
