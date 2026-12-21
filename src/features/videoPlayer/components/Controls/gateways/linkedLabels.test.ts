import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { isCodingPanelWindowCommand } from '../../../../../types/ipc/codingPanelWindow';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import { projectLinkedLabels } from '../domain/linkedLabelWindow';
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
