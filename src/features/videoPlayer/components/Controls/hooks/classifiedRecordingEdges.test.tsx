// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import React, { createRef } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import * as playback from '../../../shared/nativePlayback/nativePlaybackRegistry';
import archives from '../../../../../../electron/src/testing/timer-controls.synthetic.json';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import type { CodingPanelWindowCommand } from '../../../../../types/ipc/codingPanelWindow';
import type { CaptureSnapshot } from '../../../../../types/liveCapture';
import type { CodeWindowButton } from '../../../../../types/settings/coreTypes';
import { useCodeWindowRecordingKeys } from '../../../app/useCodeWindowRecordingKeys';
import { nativePairs, previewNativePair } from '../../../app/nativePair';
import { NativePairAction } from '../../../app/NativePairAction';
import { CustomCodeLayout } from '../CustomCodeLayout';
import * as completion from './useAutomaticRecordingCompletion';
import * as recording from '../domain/nativeRecordingEdges';
import type { ClassifiedEdge } from '../domain/nativeRecordingEdges';
import { createCodeWindowFilePayload, isCodeWindowFilePayload } from '../gateways/codeWindowRuntimeFileGateway';
import { useEnhancedCodePanelController } from './useEnhancedCodePanelController';

const transport = vi.hoisted(() => ({
  send: (_command: CodingPanelWindowCommand): void => {},
}));
vi.mock('./useCodingPanelCommands', () => ({
  useCodingPanelCommands(callback: typeof transport.send) {
    transport.send = callback;
  },
}));
vi.mock('../../../../../contexts/ActionPresetContext', () => ({
  useActionPreset: () => ({ activeActions: [] }),
}));
vi.mock('../../../../../hooks/useSettings', () => ({
  useSettings: () => ({ settings: {} }),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function scenario(variant: 'codes' | 'first' | 'second') {
  const bytes = Buffer.from(archives[variant], 'base64');
  const draft = makeNativeDraft(bytes, 'Synthetic');
  // Give the two code rows distinct titles, retaining the archive object IDs.
  // Leave the Toggle and target display names identical.
  draft.layout.buttons[0].name = 'Source';
  const saved = JSON.stringify(draft);
  const reopened: unknown = JSON.parse(saved);
  if (!isCodeWindowFilePayload(reopened)) throw Error('Invalid working copy');
  const layout = reopened.layout;
  const link = layout.nativeDraft!.links[0];
  return { link, layout, saved, reopened, bytes };
}

type Sample = ReturnType<typeof scenario>;
function mount(
  layout: Sample['layout'],
  proof: Map<Sample['link'], ClassifiedEdge> | undefined,
  mode: string,
) {
  const resolve = recording.resolveRecordingLayout;
  if (proof)
    vi.spyOn(recording, 'resolveRecordingLayout').mockImplementation(
      (document, active) => resolve(document, active, proof),
    );
  const byId = (id: string) =>
    layout.buttons.find((b) => b.scriptIdentifier === id) ?? layout.buttons.find(b => b.id === id)!;
  const session: CaptureSnapshot = {
    id: 'take',
    name: 'Synthetic',
    packagePath: '/synthetic.stpkg',
    phase: 'recording',
    elapsedSeconds: 41,
    availableEndSeconds: 40,
    mediaAngles: [],
    inputs: [
      {
        id: 'one',
        name: 'Input',
        kind: 'device',
        phase: 'recording',
        recordedSeconds: 40,
        segmentCount: 20,
      },
    ],
  };
  const getState = vi.fn(async () => ({ ...session }));
  const syncToWindow = vi.fn();
  vi.stubGlobal('electronAPI', { liveCapture: { getState }, codingPanelWindow: { syncToWindow } });
  let sequence = 0;
  const write = vi.fn((..._args: unknown[]): string => 'clip-' + ++sequence);
  const apply = vi.fn(() => true);
  const changed = vi.fn();
  const controller = renderHook(
    (time: number) =>
      useEnhancedCodePanelController({
        codingTime: time,
        captureSource: mode === 'recorded' ? undefined : session,
        documentEditable: true,
        documentRevision: 1,
        teamNames: [],
        addTimelineData: write,
        onApplyLabels: apply,
        onRecordingLayoutChange: changed,
      }),
    { initialProps: 1 },
  );
  act(() => transport.send({ type: 'layout-updated', layout }));
  const documentId = changed.mock.lastCall?.[0].scope;
  expect(documentId).toBeTruthy();
  act(() =>
    transport.send({ type: 'document-mode', documentId, mode: 'code' }),
  );
  const buttons: CodeWindowButton[] = changed.mock.lastCall?.[0].buttons;

  const send = (button: CodeWindowButton) =>
    transport.send({
      type: 'custom-button-click',
      documentId,
      buttonId: button.id,
      linkedInputBatch: syncToWindow.mock.lastCall?.[0]?.linkedInputBatch,
    });
  const keys = renderHook((current: CodeWindowButton[]) =>
    useCodeWindowRecordingKeys(current, [], send, false), { initialProps: buttons });
  const active = () =>
    controller.result.current.viewProps.activeCanvasButtonIds ?? [];
  const canvas = () => (
    <CustomCodeLayout
      layout={layout}
      activeButtonIds={active()}
      activeLabelButtons={{}}
      selectedTimelineLabels={[]}
      isRecording={active().length > 0}
      teamContext={{ team1Name: '', team2Name: '' }}
      layoutContainerRef={createRef()}
      onButtonClick={send}
    />
  );
  const { container, rerender } = render(canvas());
  const click = (id: string) =>
    fireEvent.click(
      container.querySelector(
        '[data-code-window-button="' + byId(id).id + '"]',
      )!,
    );
  const press = (id: string) => {
    const key = byId(id).nativeOrigin?.shortcut?.keys ?? byId(id).copiedShortcutEvent?.keys ?? byId(id).hotkey!.toLowerCase();
    return fireEvent.keyDown(window, {
      key,
      code: 'Key' + key.toUpperCase(),
    });
  };
  const advance = async (time: number) => {
    session.elapsedSeconds = time + 40;
    controller.rerender(mode === 'capture' ? 1 : time);
    await act(async () => vi.advanceTimersByTimeAsync(200));
  };
  const capture = async () => {
    if (mode === 'capture') {
      await act(async () =>
        transport.send({
          type: 'capture-clock',
          documentId,
          sessionId: session.id,
          enabled: true,
        }),
      );
    }
  };
  const fire = async (id: string, time: number, keyboard: boolean) => {
    await advance(time);
    // The host receives a new assignment list when a condition opens or closes.
    keys.rerender(changed.mock.lastCall?.[0].buttons);
    rerender(canvas());
    if (!keyboard) click(id);
    else expect(press(id)).toBe(false);
  };
  return {
    write,
    apply,
    send,
    buttons,
    active,
    documentId,
    getState,
    capture,
    advance,
    session,
    fire,
  };
}

const variants = [
  ['codes', 'code', 'activate'],
  ['codes', 'code', 'deactivate'],
  ['codes', 'code', 'exclusive'],
  ['first', 'action-toggle', 'activate'],
  ['second', 'action-toggle', 'deactivate'],
] as const;

// Keep the same opaque integer for three different semantics. The only
// injected fact is the independently supplied classification of one edge.
// No classification is encoded in the file or selected by a key or title.
for (const [variant, source, effect] of variants) {
  it.each(['recorded', 'delayed', 'capture'])(
    source + ' ' + effect + ' via both pointer and keyboard on %s',
    async (mode) => {
      vi.useFakeTimers();
      const { layout, link, saved, reopened, bytes } = scenario(variant);
      const from = layout.buttons.find(
        (b) => b.nativeOrigin?.ref === link.from,
      )!;
      const to = layout.buttons.find((b) => b.nativeOrigin?.ref === link.to)!;
      const meaning = {
        edgeRef: link.ref,
        edgeKind: link.kind,
        fromKind: from.nativeOrigin!.kind,
        toKind: to.nativeOrigin!.kind,
        from: link.from,
        to: link.to,
        source,
        effect,
      };
      const resolve = recording.resolveRecordingLayout;
      expect(resolve(layout).unavailable.has(from.id)).toBe(true);
      const proof = new Map([[link, meaning]]);
      const {
        write,
        send,
        buttons,
        active,
        documentId,
        getState,
        capture,
        fire,
      } = mount(layout, proof, mode);
      const a = from.scriptIdentifier!;
      const b = to.scriptIdentifier!;
      expect(buttons.map((button) => button.id)).toEqual(
        expect.arrayContaining([from.id, to.id]),
      );
      act(() =>
        transport.send({
          type: 'custom-button-click',
          buttonId: from.id,
          documentId: documentId + '-other',
        }),
      );
      expect(active()).toEqual([]);
      for (const next of ['edit', 'label', 'report', 'code'] as const) {
        act(() =>
          transport.send({ type: 'document-mode', documentId, mode: next }),
        );
        if (next !== 'code') {
          act(() => send(from));
          expect(active()).toEqual([]);
          expect(write).not.toHaveBeenCalled();
        }
      }
      // Leaving Code disarms the explicit recording clock. Opt in only
      // after returning to Code, as an operator must after changing modes.
      await capture();
      const expected: [string, number, number][] = [];
      for (const input of ['pointer', 'keyboard']) {
        const inputAt = (id: string, time: number) =>
          fire(id, time, input === 'keyboard');
        const offset = input === 'pointer' ? 0 : 10;
        const t = offset + (mode === 'capture' ? 40 : 0);
        if (effect === 'activate') {
          await inputAt(a, offset + 2);
          expect(active()).toContain(to.id);
          if (source === 'code') {
            await inputAt(a, offset + 3);
            expected.push([from.name, t + 2, t + 3]);
          } else {
            // A duplicate activation must not toggle or reset the target.
            await inputAt(a, offset + 3);
          }
          expect(active()).toEqual([to.id]);
          await inputAt(b, offset + 6);
          expected.push([to.name, t + 2, t + 6]);
        } else {
          await inputAt(b, offset + 2);
          expect(active()).toEqual([to.id]);
          await inputAt(a, offset + 4);
          expected.push([to.name, t + 2, t + 4]);
          if (source === 'code') {
            expect(active()).toEqual([from.id]);
            if (effect === 'exclusive') {
              await inputAt(b, offset + 5);
              expect(active()).toEqual([to.id]);
              await inputAt(b, offset + 8);
              expected.push([from.name, t + 4, t + 5], [to.name, t + 5, t + 8]);
            } else {
              await inputAt(a, offset + 7);
              expected.push([from.name, t + 4, t + 7]);
            }
          }
        }
        expect(active()).toEqual([]);
        expect(write.mock.calls.map((c) => c.slice(0, 3))).toEqual(expected);
      }
      expect(JSON.stringify(reopened)).toBe(saved);
      expect(bytes.toString('base64')).toBe(archives[variant]);
      expect(getState.mock.calls.length > 0).toBe(mode === 'capture');
    },
  );
}

it('requires evidence tied to the current edge and independent of persisted JSON', () => {
  const { layout, link } = scenario('codes');
  const meaning: ClassifiedEdge = {
    edgeRef: link.ref,
    edgeKind: link.kind,
    fromKind: 0,
    toKind: 0,
    from: link.from,
    to: link.to,
    source: 'code',
    effect: 'activate',
  };
  Object.assign(link, {
    effect: 'activate',
    verified: true,
    classified: meaning,
  });
  const resolve = recording.resolveRecordingLayout;
  const approvals = new Map([[link, meaning]]);
  expect(resolve(layout).recordingRoutes).toBeUndefined();
  expect(
    resolve(JSON.parse(JSON.stringify(layout)), [], approvals).recordingRoutes,
  ).toBeUndefined();
  expect(resolve(layout, [], approvals).recordingRoutes?.size).toBe(1);
  for (const bad of [
    { ...meaning, edgeKind: link.kind + 1 },
    { ...meaning, toKind: 12 },
    { ...meaning, edgeRef: link.ref + 1 },
    { ...meaning, from: link.to, to: link.from },
    { ...meaning, source: 'action-toggle' },
    { ...meaning, effect: 'unknown' },
    { ...meaning, source: 'label' },
  ]) {
    expect(
      resolve(layout, [], new Map([[link, bad as ClassifiedEdge]]))
        .recordingRoutes,
    ).toBeUndefined();
  }
});

it('rejects ambiguous chains, scripts, timing and mutable overrides before either endpoint executes', () => {
  type Case = ReturnType<typeof scenario>;
  for (const change of [
    ({ link, layout }: Case) =>
      layout.nativeDraft!.links.push({ ...link, ref: 455 }),
    ({ link }: Case) => {
      link.unresolved = true;
    },
    ({ layout }: Case) => {
      layout.buttons[0].scriptSource = 'SHOW "no partial behavior"';
    },
    ({ layout }: Case) => {
      layout.buttons[1].nativeOrigin!.sourceTiming = { lagEnabled: true };
    },
    ({ layout }: Case) => {
      layout.buttons[1].name = layout.buttons[0].name;
    },
    ({ layout }: Case) => {
      layout.buttons[2].id = layout.buttons[0].id;
    },
    ({ layout }: Case) => {
      layout.nativeDraft!.omittedLinkFields.push('unknown');
    },
    ({ layout }: Case) => {
      layout.buttonLinks = [
        {
          id: 'x',
          fromButtonId: layout.buttons[0].id,
          toButtonId: 'another',
          type: 'activate',
        },
      ];
    },
  ]) {
    const data = scenario('codes');
    change(data);
    const { link, layout } = data;
    const result = recording.resolveRecordingLayout(
      layout,
      [],
      new Map([
        [
          link,
          {
            edgeRef: link.ref,
            edgeKind: link.kind,
            fromKind: 0,
            toKind: 0,
            from: link.from,
            to: link.to,
            source: 'code',
            effect: 'activate',
          },
        ],
      ]),
    );
    expect(result.recordingRoutes).toBeUndefined();
    for (const b of layout.buttons.slice(0, 2))
      expect(result.unavailable.has(b.id)).toBe(true);
  }
});

// These records are synthetic. Only the explicit test-side proof distinguishes
// a closed group of Codes from a Label restricted to a single active Code.
function comparison(group: 'triangle' | 'restriction' | 'conditional') {
  const { reopened } = scenario('codes');
  const { layout } = reopened;
  const code = (
    ref: number,
    id: string,
    key: string,
    keyCode: number,
  ): CodeWindowButton => ({
    id: 'ref-' + id,
    scriptIdentifier: id,
    type: 'native',
    name: id,
    x: 50 * (ref - 1),
    y: 1,
    width: 45,
    height: 28,
    nativeOrigin: {
      ref,
      kind: 0,
      role: 'code',
      shortcut: { keys: key, unmodifiedKeys: key, keyCode, modifierFlags: 0 },
    },
  });
  const label = (
    ref: number,
    id: string,
    key: string,
    keyCode: number,
  ): CodeWindowButton => {
    const b = code(ref, id, key, keyCode);
    return {
      ...b,
      nativeOrigin: {
        ...b.nativeOrigin!,
        kind: 1,
        role: 'label',
        secondaryName: id + ' group',
      },
    };
  };
  const a = code(1, 'one', 'v', 9);
  const b = code(2, 'two', 'b', 11);
  if (group === 'conditional')
    b.scriptSource =
      '$tag = "Present"\nIF (button #"one" STATE=1 AND button #"two" STATE=1, ADD LABEL "Context":$tag WITH ID "x")';
  layout.buttons = [
    a,
    b,
    code(3, 'three', 'c', 8),
    label(4, 'normal', 'j', 38),
    label(5, 'limited', 'k', 40),
  ];
  const edges =
    group === 'triangle'
      ? [
          [1, 2],
          [3, 2],
          [1, 3],
        ]
      : group === 'restriction'
        ? [[5, 1]]
        : [];
  layout.nativeDraft!.links = edges.map(([from, to], i) => ({
    ref: i + 10,
    from,
    to,
    kind: 77,
    unresolved: false,
  }));
  const saved = JSON.stringify(reopened);
  const read: unknown = JSON.parse(saved);
  if (!isCodeWindowFilePayload(read))
    throw Error('Invalid synthetic working copy');
  const proof = new Map<Sample['link'], ClassifiedEdge>();
  for (const link of read.layout.nativeDraft!.links) {
    const restriction = group === 'restriction';
    proof.set(link, {
      edgeRef: link.ref,
      edgeKind: link.kind,
      from: link.from,
      to: link.to,
      fromKind: restriction ? 1 : 0,
      toKind: 0,
      source: restriction ? 'label' : 'code',
      effect: 'exclusive',
    });
  }
  return { layout: read.layout, proof, saved, read };
}

for (const mode of ['recorded', 'delayed', 'capture']) {
  it(
    'switches each classified exclusive pair on the same clock in ' + mode,
    async () => {
      vi.useFakeTimers();
      const { layout, proof, saved, read } = comparison('triangle');
      expect(
        recording.resolveRecordingLayout(layout).recordingRoutes,
      ).toBeUndefined();
      const { fire, active, write, capture } = mount(layout, proof, mode);
      await capture();
      const t = mode === 'capture' ? 40 : 0;
      const names = ['one', 'three', 'one', 'two', 'three', 'two', 'one'];
      for (const [i, id] of names.entries()) {
        await fire(id, i + 2, i % 2 === 1);
        expect(active()).toEqual(['ref-' + id]);
      }
      await fire('one', 9, true);
      expect(active()).toEqual([]);
      expect(write.mock.calls.map((c) => c.slice(0, 3))).toEqual(
        names.map((name, i) => [name, t + i + 2, t + i + 3]),
      );
      expect(JSON.stringify(read)).toBe(saved);
    },
  );

  it(
    'separates restricted, ordinary and last-recorded label targets in ' + mode,
    async () => {
      vi.useFakeTimers();
      const { layout, proof, saved, read } = comparison('restriction');
      expect(
        recording.resolveRecordingLayout(layout).recordingRoutes,
      ).toBeUndefined();
      const { fire, active, write, apply, capture } = mount(
        layout,
        proof,
        mode,
      );
      await capture();
      const normal = { group: 'normal group', name: 'normal' };
      const limited = { group: 'limited group', name: 'limited' };
      for (const reverse of [false, true]) {
        const t = reverse ? 11 : 0;
        await fire('one', t + 2, reverse);
        await fire('two', t + 3, !reverse);
        await fire('normal', t + 4, reverse);
        await fire('limited', t + 5, !reverse);
        expect(active().sort()).toEqual(['ref-one', 'ref-two']);
        await fire('one', t + 6, !reverse);
        await fire('limited', t + 7, reverse);
        expect(active()).toEqual(['ref-two']);
        await fire('two', t + 8, reverse);
        expect(active()).toEqual([]);
        expect(write.mock.calls.slice(-2).map((c) => [c[0], c[6]])).toEqual([
          ['one', [normal, limited]],
          ['two', [normal]],
        ]);
        apply.mockClear();
        await fire('limited', t + 9, !reverse);
        expect(apply).not.toHaveBeenCalled();
        await fire('normal', t + 10, reverse);
        expect(apply.mock.calls).toEqual([
          [[reverse ? 'clip-4' : 'clip-2'], [normal]],
        ]);
        expect(write).toHaveBeenCalledTimes(reverse ? 4 : 2);
      }
      expect(JSON.stringify(read)).toBe(saved);
    },
  );

  it(
    'samples conditional labels at the script owner activation in both orders in ' +
      mode,
    async () => {
      vi.useFakeTimers();
      const { layout, proof } = comparison('conditional');
      const { fire, write, capture } = mount(layout, proof, mode);
      await capture();
      for (const [i, id] of [
        'one',
        'two',
        'one',
        'two',
        'two',
        'one',
        'two',
        'one',
      ].entries())
        await fire(id, i + 2, i % 2 === 1);
      const labels = [{ group: 'Context', name: 'Present' }];
      expect(write.mock.calls.map((c) => [c[0], c[6]])).toEqual([
        ['one', labels],
        ['two', labels],
        ['two', undefined],
        ['one', undefined],
      ]);
    },
  );
}

it('never completes a group by inference or trusts a partially classified component', () => {
  for (const change of [
    ({ proof }: ReturnType<typeof comparison>) =>
      proof.delete([...proof.keys()][0]),
    ({ layout }: ReturnType<typeof comparison>) =>
      layout.nativeDraft!.links.pop(),
    ({ proof }: ReturnType<typeof comparison>) => {
      [...proof.values()][2].effect = 'activate';
    },
    ({ layout }: ReturnType<typeof comparison>) => {
      layout.buttons[1].scriptSource = 'UNKNOWN';
    },
    ({ layout }: ReturnType<typeof comparison>) => {
      layout.buttons[2].name = layout.buttons[1].name;
    },
    ({ layout, proof }: ReturnType<typeof comparison>) => {
      const [edge, meaning] = [...proof][0];
      const extra = { ...edge, ref: 24, from: edge.to, to: edge.from };
      layout.nativeDraft!.links.push(extra);
      proof.set(extra, {
        ...meaning,
        edgeRef: extra.ref,
        from: extra.from,
        to: extra.to,
      });
    },
  ]) {
    const item = comparison('triangle');
    change(item);
    const projected = recording.resolveRecordingLayout(
      item.layout,
      [],
      item.proof,
    );
    expect(projected.recordingRoutes).toBeUndefined();
    for (const id of ['one', 'two', 'three'])
      expect(projected.unavailable.has('ref-' + id)).toBe(true);
  }
});

function readPair(name = 'push-pair') {
  const bytes = Buffer.from(
    readFileSync(
      'electron/src/sportscodeWindow/' + name + '.synthetic.b64',
      'utf8',
    ),
    'base64',
  );
  return makeNativeDraft(bytes, 'Synthetic').layout;
}

it.each(['recorded', 'delayed', 'capture'])(
  'uses the saved PUSH instructions without injecting a link classification on %s',
  async (mode) => {
    vi.useFakeTimers();
    const original = readPair();
    const saved = JSON.stringify({ version: 4, layout: original });
    const reopened: unknown = JSON.parse(saved);
    if (!isCodeWindowFilePayload(reopened)) throw Error('invalid pair');
    const { layout } = reopened;
    const { write, active, capture, fire, send, documentId } = mount(
      layout,
      undefined,
      mode,
    );
    const byId = (id: string) =>
      layout.buttons.find((b) => b.scriptIdentifier === id)!;
    for (const next of ['edit', 'report', 'label', 'code'] as const) {
      act(() =>
        transport.send({ type: 'document-mode', documentId, mode: next }),
      );
      if (next !== 'code') {
        act(() => send(byId('A')));
        act(() => send(byId('shadow')));
        expect(active()).toEqual([]);
      }
    }
    await capture();
    const rows: [string, number, number][] = [];
    for (const keyboard of [false, true]) {
      const offset = keyboard ? 20 : 0;
      const t = offset + (mode === 'capture' ? 40 : 0);
      const press = (id: string, n: number) => fire(id, n + offset, keyboard);
      await press('A', 2);
      expect(active().sort()).toEqual([byId('A').id, byId('shadow').id].sort());
      await press('A', 3);
      expect(active()).toEqual([byId('shadow').id]);
      // A second DOWN cannot toggle or retime an already open destination.
      await press('A', 4);
      await press('A', 5);
      await press('shadow', 6);
      await press('observe', 7);
      await press('release7', 8);
      expect(active()).toEqual([byId('release7').id]);
      await press('release7', 9);
      // UP on an inactive destination creates no phantom row.
      await press('release7', 10);
      await press('release7', 11);
      rows.push(
        ['Trigger', t + 2, t + 3],
        ['Trigger', t + 4, t + 5],
        ['Companion', t + 1.75, t + 6],
        ['Observation', t + 7, t + 8],
        ['Boundary', t + 8, t + 9],
        ['Boundary', t + 10, t + 11],
      );
      expect(active()).toEqual([]);
      expect(write.mock.calls.map((c) => c.slice(0, 3))).toEqual(rows);
    }
    expect(JSON.stringify(reopened)).toBe(saved);
  },
);

it('binds an isolated ID pair with a readable STATE without trusting numeric edges or a saved route', () => {
  const doc = readPair();
  const trigger = doc.buttons.find((b) => b.scriptIdentifier === 'A')!;
  const receiver = doc.buttons.find((b) => b.scriptIdentifier === 'shadow')!;
  const label = doc.buttons.find((b) => b.scriptIdentifier === 'marker')!;
  trigger.name = 'Changed';
  doc.buttons.reverse();
  const view = recording.resolveRecordingLayout(doc, [receiver.id]);
  expect(view.recordingRoutes?.get(trigger.id)).toEqual({
    source: 'code',
    effect: 'activate',
    targetId: receiver.id,
  });
  expect(view.layout?.buttons.find((b) => b.id === label.id)?.labelValue).toBe(
    'Noted',
  );
  expect(view.unavailable.has(label.id)).toBe(false);
  expect(recording.resolveRecordingLayout(doc).waiting.has(label.id)).toBe(
    true,
  );
  expect(
    view.unavailable.has(
      doc.buttons.find((b) => b.scriptIdentifier === 'invalid')!.id,
    ),
  ).toBe(true);

  const byName = structuredClone(doc);
  byName.buttons.find((b) => b.id === receiver.id)!.scriptSource =
    'if (button "Changed" state=1, PUSH BUTTON UP)';
  expect(recording.resolveRecordingLayout(byName).recordingRoutes?.get(trigger.id)).toEqual({
    source: 'code', effect: 'deactivate', targetId: receiver.id,
  });

  const denied = (
    edit: (
      source: CodeWindowButton,
      target: CodeWindowButton,
      copy: typeof doc,
    ) => void,
  ) => {
    const copy = structuredClone(doc);
    const source = copy.buttons.find((b) => b.id === trigger.id)!;
    const target = copy.buttons.find((b) => b.id === receiver.id)!;
    edit(source, target, copy);
    const projection = recording.resolveRecordingLayout(copy);
    expect(projection.recordingRoutes?.has(source.id)).not.toBe(true);
    expect(projection.unavailable.has(target.id)).toBe(true);
    expect(projection.unavailable.has(label.id)).toBe(true);
    expect(projection.waiting.has(label.id)).toBe(false);
  };
  for (const script of [
    'if (button #"A" state=0, PUSH BUTTON UP)',
    'if (button "A" state=1, PUSH BUTTON UP)',
    'if (button "changed" state=1, PUSH BUTTON UP)',
    'if (button #"A" state=1, PUSH BUTTON DOWN WITH DELAY -1)',
    'if (button #"A" state=1, PUSH BUTTON DOWN)\nEXIT',
    'if (button #"shadow" state=1, PUSH BUTTON UP)',
    'if (button #"a" state=1, PUSH BUTTON DOWN)',
    'if (button #"A" state=1, PUSH BUTTON DOWN, PUSH BUTTON UP)',
    'PUSH BUTTON "Changed" DOWN IN WINDOW "Away"',
    'if (button #"A" state=1, PUSH BUTTON DOWN)\nUNKNOWN',
  ])
    denied((_, b) => {
      b.scriptSource = script;
    });
  denied((a, b) => {
    a.name = b.name;
  });
  denied((a) => {
    a.scriptSource = 'SHOW "unknown"';
  });
  denied((a, b) => {
    a.scriptSource = 'if (button #"shadow" state=1, PUSH BUTTON DOWN)';
    b.name = 'other';
  });
  denied((a, _, copy) => {
    copy.buttons[0].scriptIdentifier = a.scriptIdentifier;
  });
  denied((_, b, copy) => {
    // Two receivers can share a trigger but must not occupy one row.
    copy.buttons[0].scriptSource = b.scriptSource;
    copy.buttons[0].name = b.name;
  });
  denied((_, b, copy) => {
    copy.buttons[0].scriptSource =
      'if (button #"shadow" state=1, PUSH BUTTON UP)';
    b.name = 'other';
  });
  denied((_, b) => {
    b.nativeOrigin!.sourceTiming = {
      customLeadEnabled: true,
      customLeadSeconds: 1,
      lagEnabled: true,
      lagReactive: false,
      lagSeconds: 4,
    };
  });
  denied((a, b, copy) => {
    copy.nativeDraft!.links.push({
      ref: 124,
      from: a.nativeOrigin!.ref,
      to: b.nativeOrigin!.ref,
      kind: 1,
      unresolved: false,
    });
  });
  for (const field of [
    'omittedScriptFields',
    'omittedLinkFields',
    'omittedWindowFields',
    'omittedButtonFields',
  ] as const)
    denied((_, _target, copy) => {
      copy.nativeDraft![field].push('unread');
    });
});

// Test oracle transcribed by column from Hudl's direction -> play type
// figure and the previously audited archive, independently of the decoder.
// This is not a classifier. The wrapper and all text/keys are synthetic.
const columns = [
  [2, [186, 209, 232], [395, 398, 399]],
  [78, [255, 278, 301], [400, 401, 402]],
  [53, [324, 347, 370], [403, 404, 405]],
] as const;
function readFans() {
  const bytes = Buffer.from(
    readFileSync(
      'electron/src/sportscodeWindow/label-fans.synthetic.b64',
      'utf8',
    ),
    'base64',
  );
  const saved = JSON.stringify(makeNativeDraft(bytes, 'Anonymous'));
  const reopened: unknown = JSON.parse(saved);
  if (!isCodeWindowFilePayload(reopened)) throw Error('Invalid fan fixture');
  const { layout } = reopened;
  const proof = new Map<Sample['link'], ClassifiedEdge>();
  for (const [to, sources, refs] of columns) {
    sources.forEach((from, i) => {
      const edge = layout.nativeDraft!.links.find((l) => l.ref === refs[i])!;
      expect(edge).toEqual({
        ref: refs[i],
        from,
        to,
        kind: 1,
        unresolved: false,
      });
      proof.set(edge, {
        edgeRef: refs[i],
        edgeKind: 1,
        fromKind: 1,
        toKind: 1,
        from,
        to,
        source: 'label',
        effect: 'activate',
      });
    });
  }
  expect(proof.size).toBe(layout.nativeDraft!.links.length);
  return { proof, layout, bytes, saved, reopened };
}

it('retains different outer classes without classifying an otherwise identical label graph', () => {
  const { layout, bytes, proof } = readFans();
  const other = Buffer.from(bytes);
  const marker = other.indexOf('FixtureFamilyA');
  expect(marker).toBeGreaterThan(0);
  other.write('FixtureFamilyB', marker);
  const alternate = makeNativeDraft(other, 'Anonymous').layout;
  expect(alternate.id).not.toBe(layout.id);
  const wrapper = (draft: typeof layout) =>
    draft.nativeDraft?.archiveProfile?.shapes.find((s) => s.role === 'wrapper')
      ?.classes;
  expect(wrapper(layout)).toEqual(['FixtureFamilyA']);
  expect(wrapper(alternate)).toEqual(['FixtureFamilyB']);
  expect({ ...alternate.nativeDraft, archiveProfile: undefined }).toEqual({
    ...layout.nativeDraft,
    archiveProfile: undefined,
  });
  expect(alternate.buttons).toEqual(layout.buttons);
  for (const doc of [layout, alternate]) {
    const result = recording.resolveRecordingLayout(doc);
    expect(result.recordingRoutes).toBeUndefined();
    expect(result.unavailable.size).toBe(12);
  }
  expect(
    recording.resolveRecordingLayout(alternate, [], proof).recordingRoutes,
  ).toBeUndefined();
});

it.each(['recorded', 'delayed', 'capture'])(
  'replays all nine diagram directions only with independent edge evidence on %s',
  async (mode) => {
    vi.useFakeTimers();
    const { layout, proof, saved, reopened } = readFans();
    const { fire, capture, write, apply } = mount(layout, proof, mode);
    await capture();
    let t = 2;
    for (const key of [false, true]) {
      for (const [to, sources] of columns) {
        for (const from of sources) {
          await fire('Open', t, key);
          await fire('D' + from, t + 1, key);
          await fire('D' + from, t + 1.25, key);
          await fire('Open', t + 2, key);
          const start = t + (mode === 'capture' ? 40 : 0);
          expect(write.mock.lastCall?.slice(0, 3)).toEqual([
            'Open',
            start,
            start + 2,
          ]);
          expect(write.mock.lastCall?.[6]).toEqual([
            { group: 'Direction', name: 'D' + from },
            { group: 'Category', name: 'P' + to },
          ]);
          t += 3;
        }
        // The receiver is a normal label, not a reverse link.
        await fire('Open', t, key);
        await fire('P' + to, t + 1, key);
        await fire('Open', t + 2, key);
        expect(write.mock.lastCall?.[6]).toEqual([
          { group: 'Category', name: 'P' + to },
        ]);
        await fire('D' + sources[0], t + 3, key);
        expect(apply).not.toHaveBeenCalled();
        t += 4;
      }
    }
    expect(write).toHaveBeenCalledTimes(24);
    expect(JSON.stringify(reopened)).toBe(saved);
  },
);

it('disqualifies a whole fan on an unproved, reversed or differently ordered arm', () => {
  for (const fault of ['missing', 'reverse', 'before', 'mixed', 'duplicate']) {
    const { layout, proof } = readFans();
    const edge = [...proof.keys()][0];
    if (fault === 'missing') proof.delete(edge);
    if (fault === 'reverse') [edge.to, edge.from] = [edge.from, edge.to];
    if (fault === 'before')
      layout.buttons.find(
        (b) => b.nativeOrigin?.ref === edge.to,
      )!.nativeOrigin!.applyLabelBeforeDeactivations = true;
    if (fault === 'mixed') proof.get(edge)!.effect = 'exclusive';
    if (fault === 'duplicate') {
      const other = { ...edge, ref: 800 };
      layout.nativeDraft!.links.push(other);
      proof.set(other, { ...proof.get(edge)!, edgeRef: 800 });
    }
    const result = recording.resolveRecordingLayout(layout, [], proof);
    expect(result.unavailable.size).toBe(4);
    expect(result.recordingRoutes?.size).toBe(6);
  }
});

it.each(['recorded', 'delayed', 'capture'])(
  'applies an archived PUSH label once to the new and already active Codes on %s',
  async (mode) => {
    vi.useFakeTimers();
    const layout = readPair();
    const { fire, capture, write } = mount(layout, undefined, mode);
    await capture();
    for (const key of [true, false]) {
      const t = key ? 2 : 10;
      await fire('observe', t, key);
      await fire('phase2', t + 1, key);
      await fire('phase2', t + 2, key);
      await fire('observe', t + 3, key);
      await fire('observe', t + 4, key);
      await fire('observe', t + 5, key);
      expect(write.mock.calls.slice(-3).map((c) => [c[0], c[6]])).toEqual([
        ['Series', [{ group: 'Play', name: 'Started' }]],
        ['Observation', [{ group: 'Play', name: 'Started' }]],
        ['Observation', undefined],
      ]);
    }
  },
);

it('refuses a label PUSH with shutdown, unknown order, before order, missing group or timing', () => {
  for (const fault of ['up', 'unknown', 'before', 'group', 'timing']) {
    const layout = readPair();
    const target = layout.buttons.find((b) => b.scriptIdentifier === 'play3')!;
    if (fault === 'up')
      target.scriptSource = target.scriptSource!.replace('DOWN', 'UP');
    if (fault === 'unknown')
      delete target.nativeOrigin!.applyLabelBeforeDeactivations;
    if (fault === 'before')
      target.nativeOrigin!.applyLabelBeforeDeactivations = true;
    if (fault === 'group') delete target.nativeOrigin!.secondaryName;
    if (fault === 'timing')
      target.nativeOrigin!.sourceTiming = {
        customLeadEnabled: true,
        customLeadSeconds: 1,
      };
    const result = recording.resolveRecordingLayout(layout);
    expect(result.unavailable.has(target.id)).toBe(true);
    expect(result.recordingRoutes?.size).toBe(2);
  }
});

it.each(['recorded', 'delayed', 'capture'])(
  'keeps the last group choice across manual and linked presses on %s',
  async (mode) => {
    vi.useFakeTimers();
    const { fire, capture, write } = mount(readPair(), undefined, mode);
    await capture();
    await fire('observe', 2, false);
    await fire('override', 3, true);
    await fire('phase2', 4, true);
    await fire('observe', 5, true);
    await fire('override', 6, false);
    await fire('phase2', 7, false);
    expect(write.mock.calls.map((c) => [c[0], c[6]])).toEqual([
      ['Observation', [{ group: 'Play', name: 'Started' }]],
      ['Series', [{ group: 'Play', name: 'Ended' }]],
    ]);
  },
);

it.each(['recorded', 'delayed', 'capture'].flatMap(mode =>
  ['push-group', 'versioned-push-group'].map(file => ({mode, file}))))(
  'starts and stops independent PUSH receivers and applies separate label groups on $mode / $file',
  async ({mode, file}) => {
    vi.useFakeTimers();
    const layout = readPair(file);
    const original = JSON.stringify(layout);
    const { fire, active, write, capture } = mount(layout, undefined, mode);
    await capture();
    for (const keyboard of [false, true]) {
      const offset = keyboard ? 20 : 0;
      const t = offset + (mode === 'capture' ? 40 : 0);
      const press = (id: string, n: number) => fire(id, offset + n, keyboard);
      await press('angle1', 1);
      await press('begin7', 2);
      expect(active()).toHaveLength(3);
      await press('begin7', 3);
      await press('angle1', 4);
      await press('angle2', 5);
      await press('def1', 6);
      await press('def2', 7);
      await press('close4', 8);
      expect(active()).toHaveLength(1);
      await press('close4', 9);
      await press('tag8', 10);
      await press('tag8', 11);
      expect(active()).toEqual([]);
      const rows = write.mock.calls.slice(-7);
      expect(rows.map(c => c.slice(0,3))).toEqual([
        ['Entry', t + 2, t + 3], ['Lane', t + .75, t + 4],
        ['Zone', t + 1.5, t + 5], ['First', t + 6, t + 8],
        ['Second', t + 7, t + 8], ['Exit', t + 8, t + 9],
        ['Decision', t + 10, t + 11],
      ]);
      expect(rows[6][6]).toEqual([{group:'Place',name:'Inside'},{group:'Side',name:'Left'}]);
    }
    expect(write).toHaveBeenCalledTimes(14);
    expect(JSON.stringify(layout)).toBe(original);
  },
);

it('preflights the last occupied row before starting any sibling or the trigger', async () => {
  vi.useFakeTimers();
  const layout = readPair('push-group');
  const other = layout.buttons.find(b => b.scriptIdentifier === 'def1')!;
  other.name = 'Zone';
  const { fire, active, write } = mount(layout, undefined, 'recorded');
  await fire('def1', 1, false);
  await fire('begin7', 2, true);
  expect(active()).toEqual([other.id]);
  await fire('def1', 3, false);
  expect(write.mock.calls.map(c => c.slice(0,3))).toEqual([['Zone',1,3]]);
});

it.each(['recorded', 'delayed', 'capture'])(
  'advances literal delays on %s samples, with independent clocks and cold idle state',
  async (mode) => {
    vi.useFakeTimers();
    const layout = readPair('push-clock');
    const original = JSON.stringify(layout);
    const { capture, active, fire, advance, write } = mount(layout, undefined, mode);
    const id = (name: string) => layout.buttons.find(b => b.scriptIdentifier === name)!.id;
    expect(active()).toEqual([]);
    await capture();
    for (const keyboard of [false, true]) {
      const t = keyboard ? 12 : 2;
      const start = t + (mode === 'capture' ? 40 : 0);
      await fire('stopMe', t, keyboard);
      await fire('begin', t, keyboard);
      await fire('A', t, keyboard);
      if (mode === 'capture') {
        // The playhead can seek while recording time continues.
        act(() => { window.dispatchEvent(new CustomEvent('video-seek-start')); });
      }
      await act(async () => vi.advanceTimersByTimeAsync(4000));
      expect(active()).toHaveLength(3);
      await advance(t + .99);
      expect(active()).not.toContain(id('step1'));
      await advance(t + 1);
      expect(active()).toContain(id('step1'));
      expect(active()).not.toContain(id('step2'));
      // Cross two downstream deadlines in one update, including the UP.
      await advance(t + 3.25);
      expect(active()).toHaveLength(5);
      expect(active()).not.toContain(id('stopMe'));
      for (const name of ['last','step2','step1','begin','A'])
        await fire(name,t+4,keyboard);
      expect(write.mock.calls.slice(-6).map(c=>c.slice(0,3))).toEqual([
        ['Timed interval', start, start+3],
        ['Trail', start+2, start+4],
        ['Lane two', start+2, start+4],
        ['Lane one', start+.75, start+4],
        ['Start sequence', start, start+4],
        ['Signal', start, start+4],
      ]);
      expect(active()).toEqual([]);
    }
    expect(JSON.stringify(layout)).toBe(original);
    expect(write).toHaveBeenCalledTimes(12);
  },
);

it.each(['seek', 'reverse', 'mode', 'close', 'revision', 'target', 'restart'])(
  'discards pending DOWN after %s even when the old deadline is crossed',
  async (reason) => {
    vi.useFakeTimers();
    const layout = readPair('push-clock');
    const { active, advance, fire, documentId, write } = mount(layout, undefined, 'recorded');
    await fire('begin', 2, true);
    if (reason === 'seek') act(() => { window.dispatchEvent(new CustomEvent('video-seek-start')); });
    if (reason === 'reverse') await advance(1);
    if (reason === 'mode') {
      for (const mode of ['edit','code'] as const)
        act(() => transport.send({type:'document-mode', documentId, mode}));
    }
    if (reason === 'revision')
      act(() => transport.send({type:'layout-updated',layout:structuredClone(layout)}));
    if (reason === 'close' || reason === 'restart') await fire('begin',2.25,false);
    if (reason === 'restart') await fire('begin',2.5,true);
    if (reason === 'target') {
      await fire('step1',2.2,false);
      await fire('step1',2.3,true);
    }
    await advance(3.1);
    expect(active()).toHaveLength(reason === 'close' ? 0 : 1);
    if (reason === 'restart') {
      await advance(3.5);
      expect(active()).toHaveLength(2);
      await fire('begin',3.75,true);
    }
    await advance(12);
    expect(active()).toHaveLength(reason === 'close' ? 0 : 1);
    expect(write.mock.calls.every(c=>['Start sequence','Lane one'].includes(String(c[0])))).toBe(true);
  },
);

it('binds delayed UP to the current interval and never closes a later interval', async () => {
  vi.useFakeTimers();
  const { active, advance, fire, write } = mount(readPair('push-clock'), undefined, 'delayed');
  await fire('A',1,true);
  await fire('stopMe',2,true);
  await advance(5);
  expect(write).not.toHaveBeenCalled();
  await fire('A',5,false);
  await fire('A',6,false);
  await fire('stopMe',7,true);
  await fire('stopMe',8,false);
  await advance(10);
  expect(active()).toHaveLength(2);
  expect(write.mock.calls.map(c=>c.slice(0,3))).toEqual([['Signal',1,5],['Timed interval',2,7]]);
});

it('never executes a pending step after Capture stops', async () => {
  vi.useFakeTimers();
  const { capture, advance, fire, active, session, write } = mount(readPair('push-clock'),undefined,'capture');
  await capture();
  await fire('begin',2,false);
  await advance(2.5);
  session.phase = 'stopping';
  await advance(7);
  expect(active()).toEqual([]);
  expect(write.mock.calls.map(c=>c.slice(0,3))).toEqual([['Start sequence',42,42.5]]);
});

it.each([1, 7])('leaves the target open when UP from %s would save a reverse or empty interval', async (at) => {
  vi.useFakeTimers();
  const { active, fire, advance, write } = mount(readPair('push-clock'), undefined, 'recorded');
  await fire('stopMe', 10, false);
  await fire('A', at, true);
  await advance(at + 3.25);
  expect(active()).toHaveLength(2);
  expect(write).not.toHaveBeenCalled();
  await fire('stopMe', 11, false);
  expect(write.mock.calls[0].slice(0,3)).toEqual(['Timed interval',10,11]);
});

it.each(['recorded', 'capture'])('isolates unconfirmed native seeks from the %s clock', async mode => {
  vi.useFakeTimers();
  const owner = { seekRevision: 1, hasConfirmedSeek: false };
  vi.mocked(vi.spyOn(playback, 'getNativePlayback'), { partial: true }).mockReturnValue(owner);
  const { active, fire, advance, capture, write } = mount(readPair('push-clock'), undefined, mode);
  await capture();
  await fire('begin', 2, true);
  expect(active()).toHaveLength(mode === 'capture' ? 1 : 0);
  owner.hasConfirmedSeek = true;
  await advance(20);
  expect(active()).toHaveLength(mode === 'capture' ? 4 : 0);
  if (mode === 'recorded') {
    await fire('begin', 20, false);
    owner.seekRevision++;
    await advance(24);
    expect(active()).toHaveLength(1);
  }
  expect(write).not.toHaveBeenCalled();
});

function switchDocument(){
  const template=readPair('push-clock');
  const base={x:10,y:10,width:100,height:30};
  template.buttons=[
    {...base,id:'gate',scriptIdentifier:'Gate',type:'toggle',hotkey:'u',name:'Period'},
    {...base,id:'row',scriptIdentifier:'Row',type:'action',hotkey:'k',name:'Session'},
    {...base,id:'tag',scriptIdentifier:'Tag',type:'label',hotkey:'g',name:'Phase',labelValue:'Stale',
      scriptSource:'IF (BUTTON #"Gate" STATE = 1, RENAME "First period", RENAME "Second period")'},
  ];
  delete template.nativeDraft;
  const payload=createCodeWindowFilePayload(template);
  expect(payload.version).toBe(6);
  expect(isCodeWindowFilePayload({...payload,version:3})).toBe(false);
  const decoded:unknown=JSON.parse(JSON.stringify(payload));
  if(!isCodeWindowFilePayload(decoded))throw Error('Invalid switch document');
  return decoded.layout;
}
it.each(['recorded','delayed','capture'])('uses a local switch as STATE without creating a row on %s',async mode=>{
  vi.useFakeTimers();
  const doc=switchDocument();
  const original=JSON.stringify(doc);
  const {fire,capture,active,write,documentId}=mount(doc,undefined,mode);
  await capture();
  for (const key of [true,false]) {
    const t=key?2:7;
    await fire('Gate',t-1,key);
    expect(active()).toEqual(['gate']);
    await fire('Row',t,key);
    await fire('Tag',t+.5,key);
    await fire('Gate',t+1,!key);
    expect(active()).toEqual(['row']);
    await fire('Row',t+2,!key);
    const start=t+(mode==='capture'?40:0);
    expect(write.mock.lastCall?.slice(0,3)).toEqual(['Session',start,start+2]);
    expect(write.mock.lastCall?.[6]).toEqual([{group:'Phase',name:'First period'}]);
  }
  await fire('Gate',11,false);
  act(()=>transport.send({type:'document-mode',documentId,mode:'label'}));
  expect(active()).toEqual([]);
  expect(write).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(doc)).toBe(original);
});
it('rejects a switch carrying a foreign script or recording link, including dependent labels',()=>{
  for(const linked of [true,false]){
    const doc=switchDocument();
    if(linked)doc.buttonLinks=[{id:'foreign',fromButtonId:'gate',toButtonId:'row',type:'activate'}];
    else doc.buttons[0].scriptSource='UNKNOWN';
    const projected=recording.resolveRecordingLayout(doc,['gate']);
    expect(projected.unavailable.has('gate')).toBe(true);
    expect(projected.unavailable.has('tag')).toBe(true);
  }
});

it.each(['recorded','delayed','capture'])('switches explicit exclusive Toggles without stopping the Code on %s',async mode=>{
  vi.useFakeTimers();
  const doc=switchDocument();
  for(const hotkey of ['b','n'])
    doc.buttons.push({...doc.buttons[0],id:hotkey,name:hotkey,scriptIdentifier:hotkey,hotkey});
  doc.buttonLinks=[['gate','b'],['n','gate'],['b','n']].map(([fromButtonId,toButtonId],i)=>({
    id:String(i),type:'exclusive',fromButtonId,toButtonId,
  }));
  const saved=JSON.stringify(createCodeWindowFilePayload(doc));
  const copy:unknown=JSON.parse(saved);
  if(!isCodeWindowFilePayload(copy))throw Error('bad switch endpoints');
  const {fire,capture,active,write}=mount(copy.layout,undefined,mode);
  await capture();
  await fire('Gate',1,true);
  await fire('Row',2,false);
  await fire('b',2.5,false);
  expect(active()).toEqual(['row','b']);
  await fire('n',3,true);
  expect(active()).toEqual(['row','n']);
  await fire('Gate',3.5,false);
  expect(active()).toEqual(['row','gate']);
  await fire('Tag',4,true);
  await fire('b',4.5,true);
  await fire('Row',5,true);
  expect(active()).toEqual(['b']);
  expect(write).toHaveBeenCalledTimes(1);
  const start=mode==='capture'?42:2;
  expect(write.mock.lastCall?.slice(0,3)).toEqual(['Session',start,start+3]);
  expect(write.mock.lastCall?.[6]).toEqual([{group:'Phase',name:'First period'}]);
  expect(JSON.stringify(copy)).toBe(saved);
});

it.each(['recorded','delayed','capture'])('binds conditional STCW label text to the live exclusive switch, not its saved fallback on %s',async mode=>{
  vi.useFakeTimers();
  const doc=switchDocument();
  doc.buttons.push({...doc.buttons[0],id:'alt',name:'Alternative',scriptIdentifier:'Next',hotkey:'n'});
  doc.buttonLinks=[{id:'pair',fromButtonId:'gate',toButtonId:'alt',type:'exclusive'}];
  doc.buttons[2].scriptSource=[
    '$first=BUTTON #"Gate" STATE',
    '$second=BUTTON #"Next" STATE',
    'IF ($first=1 OR $second=1, MOVE BUTTON FRONT, MOVE BUTTON BACK)',
    'IF ($first=1 OR $second=1, RENAME GROUP "Result")',
    'IF ($second=1, RENAME "After", RENAME "Before")',
    'IF ($second=1, TEXT COLOR (100,0,0), TEXT COLOR (0,0,0))',
  ].join('\n');
  const text=JSON.stringify(createCodeWindowFilePayload(doc));
  const decoded:unknown=JSON.parse(text);
  if(!isCodeWindowFilePayload(decoded))throw Error('invalid document');
  const {fire,capture,write,active}=mount(decoded.layout,undefined,mode);
  await capture();
  for (const key of [true,false]) {
    const t=key?2:7;
    await fire('Row',t,key);
    await fire('Gate',t+.25,!key);
    if(!key)await fire('Next',t+.5,key);
    expect(active()).toContain(key?'gate':'alt');
    await fire('Tag',t+1,key);
    await fire(key?'Gate':'Next',t+1.25,!key);
    await fire('Tag',t+1.5,false);
    await fire('Row',t+2,!key);
    expect(write.mock.lastCall?.[6]).toEqual([{group:'Result',name:key?'Before':'After'}]);
    expect(active()).toEqual([]);
  }
  expect(JSON.stringify(decoded)).toBe(text);
});

it.each([true, false])('does not label an expired automatic interval before the next completion effect (key=%s)', async key=>{
  vi.useFakeTimers();
  const doc=readPair('Play');
  const source=doc.buttons.find(b=>b.scriptIdentifier==='start')!;
  source.nativeOrigin!.sourceTiming={
    customLeadEnabled:true,customLeadSeconds:0,
    lagEnabled:true,lagReactive:false,lagSeconds:2,
  };
  // Delay the cleanup effect only. The real committed clock, key routes,
  // button controller and completion logic still own the recording.
  const complete=completion.useAutomaticRecordingCompletion;
  let defer=true;
  vi.spyOn(completion,'useAutomaticRecordingCompletion').mockImplementation(
    (position,...args)=>complete(defer ? null : position,...args),
  );
  const {fire,advance,active,write}=mount(doc,undefined,'recorded');
  await fire('start',1,!key);
  await fire('contextual',3,key);
  expect(active()).toEqual([source.id]);
  defer=false;
  await advance(3.25);
  expect(write.mock.lastCall?.slice(0,3)).toEqual(['Drive',1,3]);
  expect(write.mock.lastCall?.[6] ?? []).toEqual([]);
  await fire('start',4,key);
  await fire('contextual',5,!key);
  await advance(6);
  expect(write.mock.lastCall?.[6]).toEqual([{group:'Decision',name:'Context Entry'}]);
});

it.each(['recorded', 'delayed', 'capture'])(
  'hands two independent saved PUSH programs over at one %s clock sample',
  async mode => {
    vi.useFakeTimers();
    const layout = readPair('push-handoff');
    // Re-order the receivers and rename the ID-bound source in the copy.
    layout.buttons.reverse();
    const byId = (id: string) => layout.buttons.find(b => b.scriptIdentifier === id)!;
    byId('start1').name = 'Edited starter';
    const saved = JSON.stringify({ version: 4, layout });
    const doc: unknown = JSON.parse(saved);
    if (!isCodeWindowFilePayload(doc)) throw Error('invalid file');
    const { fire, active, write, capture } = mount(doc.layout, undefined, mode);
    await capture();
    const offset = mode === 'capture' ? 40 : 0;
    const open = (...ids: string[]) => expect([...active()].sort()).toEqual(ids.map(x => byId(x).id).sort());
    open();
    await fire('start1', 2, true);
    await fire('swap3', 3, false); // the opposing condition is still down
    open('start1', 'early2');
    expect(write).not.toHaveBeenCalled();
    await fire('start1', 4, false);
    await fire('phaseLabel', 5, true);
    await fire('swap3', 6, false);
    open('swap3', 'late8');
    await fire('end7', 7, true);
    open('swap3', 'late8');
    await fire('swap3', 8, true);
    await fire('phaseLabel', 9, false);
    await fire('swap3', 10, true); // already-open destination keeps its lead
    await fire('swap3', 11, false);
    await fire('end7', 12, false);
    await fire('end7', 13, true);
    open();
    expect(write.mock.calls.map(([name, from, to]) => [name, Number(from) - offset, Number(to) - offset])).toEqual([
      ['Edited starter', 2, 4], ['First phase', 1.5, 6],
      ['Change', 6, 8], ['Change', 10, 11], ['Second phase', 5.75, 12],
      ['Final marker', 12, 13],
    ]);
    expect(write.mock.calls[1][6]).toEqual([{ group: 'Period', name: 'Opening' }]);
    expect(write.mock.calls[4][6]).toEqual([{ group: 'Period', name: 'Closing' }]);
    expect(JSON.stringify(doc)).toEqual(saved);
  },
);

it('does not stop a phase when another button already owns the incoming row', async () => {
  vi.useFakeTimers();
  const layout = readPair('push-handoff');
  const early = layout.buttons.find(b => b.scriptIdentifier === 'early2')!;
  const marker = layout.buttons.find(b => b.scriptIdentifier === 'end7')!;
  layout.buttons.push({ ...marker, id: 'other-row', name: 'Second phase', scriptIdentifier: 'other',
    nativeOrigin: { ...marker.nativeOrigin!, ref: 9999, shortcut: undefined } });
  const { fire, active, write } = mount(layout, undefined, 'recorded');
  await fire('other', 1, false);
  await fire('start1', 2, false);
  await fire('start1', 3, true);
  await fire('swap3', 4, true);
  expect([...active()].sort()).toEqual([early.id, 'other-row'].sort());
  expect(write).toHaveBeenCalledTimes(1);
});

it.each(['timer', 'link', 'same-row', 'extra-start', 'unpaired', 'duplicate', 'cycle'])(
  'declines an unsafe mixed route (%s) before the boundary can switch rows',
  fault => {
    const layout = readPair('push-handoff');
    const get = (id: string) => layout.buttons.find(b => b.scriptIdentifier === id)!;
    const incoming = get('late8');
    const source = get('swap3');
    if (fault === 'timer') incoming.nativeOrigin!.sourceTiming = {
      customLeadEnabled: true, customLeadSeconds: 0, lagEnabled: true, lagSeconds: 1, lagReactive: false,
    };
    if (fault === 'link') layout.nativeDraft!.links.push({
      from: incoming.nativeOrigin!.ref, to: get('monitor').nativeOrigin!.ref, kind: 1, ref: 9000, unresolved: false,
    });
    if (fault === 'same-row') incoming.name = get('early2').name;
    if (fault === 'extra-start') incoming.scriptSource += '\nIF (BUTTON #"start1" STATE=1,PUSH BUTTON DOWN)';
    if (fault === 'unpaired') incoming.scriptSource = incoming.scriptSource!.split('\n').slice(0, 2).join('\n');
    if (fault === 'duplicate') get('monitor').scriptIdentifier = 'swap3';
    if (fault === 'cycle') source.scriptSource = 'IF (BUTTON #"late8" STATE=1,PUSH BUTTON DOWN)';
    const view = recording.resolveRecordingLayout(layout);
    expect(view.recordingRoutes?.has(source.id) ?? false).toBe(false);
    for (const receiver of [get('early2'), incoming])
      expect(view.unavailable.has(receiver.id)).toBe(true);
  },
);

it.each(['recorded', 'delayed', 'capture'])(
  'keeps a plain local start pair on the selected clock without a Toggle or native metadata (%s)',
  async (mode) => {
    vi.useFakeTimers();
    const layout: Sample['layout'] = {
      id: 'pair', name: 'Paired codes', canvasWidth: 320, canvasHeight: 120,
      buttons: ['A','B','C'].map((id, i) => ({
        type: 'action', id, name: 'Row ' + id, hotkey: id.toLowerCase(),
        scriptIdentifier: id, x: 100 * i, y: 5, width: 80, height: 40,
        leadTimeSeconds: i === 1 ? 1 : 0, lagTimeSeconds: i === 1 ? 1 : 0,
      })),
      buttonLinks: [
        { id:'init', fromButtonId:'A', toButtonId:'B', type:'start' },
        { id:'stop', fromButtonId:'C', toButtonId:'B', type:'deactivate' },
      ],
    };
    const { capture, fire, write, active } = mount(layout, undefined, mode);
    const base = mode === 'capture' ? 40 : 0;
    await capture();
    await fire('A', 3, true);
    expect([...active()].sort()).toEqual(['A','B']);
    await fire('A', 4, false);
    expect(active()).toEqual(['B']);
    await fire('C', 6, true);
    await fire('C', 8, false);
    expect(active()).toEqual([]);
    expect(write.mock.calls.map(call=>call.slice(0,3))).toEqual([
      ['Row A',base+3,base+4], ['Row B',base+2,base+7], ['Row C',base+6,base+8],
    ]);
  },
);

it.each(['recorded', 'delayed', 'capture'])(
  'keeps independently classified source labels off a concurrent Code on %s',
  async mode => {
    vi.useFakeTimers();
    const layout = readPair('versioned-push-group');
    const get = (id: string) => layout.buttons.find(b => b.scriptIdentifier === id)!;
    const source = get('tag8');
    const targets = [get('how'), get('who')];
    const edges = targets.map((target, i) => {
      delete target.scriptSource;
      return { ref: 20000+i, from: source.nativeOrigin!.ref, to: target.nativeOrigin!.ref,
        kind: 700+i, unresolved: false };
    });
    layout.nativeDraft!.links = edges;
    const proof = new Map<Sample['link'], ClassifiedEdge>(edges.map(edge => [edge, {
      edgeRef: edge.ref, edgeKind: edge.kind, fromKind: 0, toKind: 1,
      from: edge.from, to: edge.to, source: 'code', target: 'source-label', effect: 'activate',
    }]));
    const blocked = () => recording.resolveRecordingLayout(layout, [], proof).unavailable.has(source.id);
    expect(recording.resolveRecordingLayout(layout).unavailable.has(source.id)).toBe(true);
    const second = proof.get(edges[1])!;
    proof.delete(edges[1]);
    expect(blocked()).toBe(true);
    proof.set(edges[1], second);
    const old = targets[1].nativeOrigin!.secondaryName;
    targets[1].nativeOrigin!.secondaryName = targets[0].nativeOrigin!.secondaryName;
    expect(blocked()).toBe(true);
    targets[1].nativeOrigin!.secondaryName = old;
    expect(blocked()).toBe(false);
    const { fire, capture, write } = mount(layout, proof, mode);
    await capture();
    await fire('angle1', 1, false);
    await fire('tag8', 2, true);
    await fire('tag8', 3, false);
    await fire('angle1', 4, true);
    expect(write.mock.calls.map(c => c[0])).toEqual(['Decision', 'Lane']);
    expect(write.mock.calls[0][6]).toEqual(expect.arrayContaining([
      { group: 'Side', name: 'Left' }, { group: 'Place', name: 'Inside' },
    ]));
    expect(write.mock.calls[1][6] ?? []).toEqual([]);
  },
);

// One stored reference, not two activation instructions. The operator authors
// the pair; the untouched native graph must stay blocked in both directions.
function possessionPairFixture(kind: number) {
  const { layout } = comparison('triangle');
  const [first, second] = layout.buttons;
  const [edge, other] = layout.nativeDraft!.links;
  edge.kind = kind;
  other.kind = 2;
  layout.nativeDraft!.links = [edge, other];
  first.nativeOrigin!.sourceTiming = {
    customLeadEnabled: true,
    customLeadSeconds: 0.5,
    lagEnabled: false,
  };
  second.nativeOrigin!.sourceTiming = {
    customLeadEnabled: true,
    customLeadSeconds: 0,
    lagEnabled: false,
  };
  second.scriptSource = 'RENAME "Do not inherit"';
  return { layout, first, second, edge };
}

it('requires explicit confirmation from the inspector, including the other endpoint', async () => {
  const { layout, second, edge } = possessionPairFixture(0);
  const create = vi.fn();
  const pane = render(
    <NativePairAction layout={layout} source={second} onCreate={create} />,
  );
  const pick = async () => {
    fireEvent.mouseDown(pane.getByRole('combobox'));
    fireEvent.click(await pane.findByRole('option', { name: /one.*two/ }));
    expect(create).not.toHaveBeenCalled();
    fireEvent.mouseDown(pane.getByRole('combobox', { name: '動作と向き' }));
    fireEvent.click(await pane.findByRole('option', { name: /排他：/ }));
  };
  await pick();
  expect(pane.getByText(/ほかの接続（1件）/)).toBeTruthy();
  fireEvent.click(pane.getByText('ペア作成をやめる'));
  expect(create).not.toHaveBeenCalled();
  await pick();
  fireEvent.click(pane.getByText('選んだ動作で2つを追加'));
  expect(create).toHaveBeenCalledTimes(1);
  const updated = create.mock.calls[0][0];
  expect(updated.nativeDraft.links[0]).toEqual(edge);
  expect(updated.buttonLinks).toHaveLength(1);
  expect(updated.buttonLinks[0].type).toBe('exclusive');
  expect(nativePairs(layout, second)).toHaveLength(2);
});

it.each([
  'reverse',
  'ambiguous',
  'readOnly',
  'duplicateKey',
  'unresolved',
  'fixed',
  'duplicateName',
  'detached',
  'reserved',
])('refuses unsafe pair creation: %s', (reason) => {
  const { layout, first, second, edge } = possessionPairFixture(0);
  const draft = layout.nativeDraft!;
  if (reason === 'reverse')
    draft.links.push({ ...edge, ref: 81, from: edge.to, to: edge.from });
  if (reason === 'ambiguous') layout.buttons[2].nativeOrigin!.ref = edge.from;
  if (reason === 'readOnly') draft.isReadOnly = true;
  if (reason === 'duplicateKey')
    second.nativeOrigin!.shortcut = first.nativeOrigin!.shortcut;
  if (reason === 'unresolved') edge.unresolved = true;
  if (reason === 'fixed')
    second.nativeOrigin!.sourceTiming = {
      customLeadEnabled: true,
      customLeadSeconds: 1,
      lagEnabled: true,
      lagSeconds: 2,
      lagReactive: false,
    };
  if (reason === 'duplicateName') second.name = first.name;
  if (reason === 'reserved')
    second.nativeOrigin!.shortcut = {
      keyCode: 49,
      keys: ' ',
      unmodifiedKeys: ' ',
      modifierFlags: 0,
    };
  const before = JSON.stringify(layout);
  const result = previewNativePair(
    layout,
    first,
    reason === 'detached' ? { ...edge } : edge,
    ['c1', 'c2', 'e'],
    'exclusive',
  );
  expect(result).toHaveProperty('reason');
  expect(JSON.stringify(layout)).toBe(before);
});

for (const mode of ['recorded', 'delayed', 'capture']) {
  it.each([false, true])(
    'switches a single confirmed pair after reopen on ' +
      mode +
      ' (reverse first: %s)',
    async (reverse) => {
      vi.useFakeTimers();
      const { layout, first, second, edge } = possessionPairFixture(
        reverse ? 77 : 0,
      );
      const before = JSON.stringify(layout);
      const preview = previewNativePair(
        layout,
        reverse ? second : first,
        edge,
        ['local-a', 'local-b', 'edge'],
        'exclusive',
      );
      if ('reason' in preview) throw Error(preview.reason);
      const payload = createCodeWindowFilePayload(preview.layout);
      const saved = JSON.stringify(payload);
      const restored: unknown = JSON.parse(saved);
      if (!isCodeWindowFilePayload(restored))
        throw Error('Not a working document');
      const doc = restored.layout;
      expect(doc.buttonLinks).toEqual([
        {
          type: 'exclusive',
          id: 'edge',
          fromButtonId: 'local-a',
          toButtonId: 'local-b',
        },
      ]);
      expect(doc.nativeDraft).toEqual(layout.nativeDraft);
      expect(
        doc.buttons
          .slice(-2)
          .every(
            (b) => !b.scriptSource && !b.nativeOrigin && !b.scriptIdentifier,
          ),
      ).toBe(true);
      for (const id of [first.id, second.id, layout.buttons[2].id])
        expect(recording.resolveRecordingLayout(doc).unavailable.has(id)).toBe(
          true,
        );
      expect(
        previewNativePair(
          doc,
          doc.buttons[1],
          doc.nativeDraft!.links[0],
          ['x', 'y', 'z'],
          'exclusive',
        ),
      ).toHaveProperty('reason');
      const { fire, active, write, capture } = mount(doc, undefined, mode);
      await capture();
      const t = mode === 'capture' ? 40 : 0;
      const [a, b] = reverse ? ['local-b', 'local-a'] : ['local-a', 'local-b'];
      for (const [i, id] of [a, b, a].entries()) {
        await fire(id, 2 + 2 * i, (i === 1) !== reverse);
        expect(active()).toEqual([id]);
      }
      await fire(a, 8, !reverse);
      expect(active()).toEqual([]);
      expect(write.mock.calls.map((c) => c.slice(0, 3))).toEqual(
        [a, b, a].map((id, i) => [
          id === 'local-a' ? 'one' : 'two',
          t + 2 + 2 * i - (id === 'local-a' ? 0.5 : 0),
          t + 4 + 2 * i,
        ]),
      );
      expect(JSON.stringify(layout)).toBe(before);
      expect(JSON.stringify(restored)).toBe(saved);
    },
  );
}

function reopenedPair(action: Parameters<typeof previewNativePair>[4]) {
  const { layout, first, edge } = possessionPairFixture(49);
  if (
    action === 'restrict' ||
    action === 'label-stop' ||
    action === 'label-after'
  )
    edge.to = layout.buttons[3].nativeOrigin!.ref;
  const result = previewNativePair(
    layout,
    first,
    edge,
    ['initiator', 'peer', 'pair-link'],
    action,
  );
  if ('reason' in result) throw Error(result.reason);
  const saved: unknown = JSON.parse(
    JSON.stringify(createCodeWindowFilePayload(result.layout)),
  );
  if (!isCodeWindowFilePayload(saved)) throw Error('Invalid saved pair');
  expect(saved.layout.nativeDraft).toEqual(layout.nativeDraft);
  expect(saved.layout.buttonLinks).toHaveLength(1);
  return saved.layout;
}
for (const mode of ['recorded', 'delayed', 'capture']) {
  it.each([
    'start',
    'reverse-start',
    'deactivate',
    'reverse-deactivate',
  ] as const)('directed pair %s on ' + mode, async (action) => {
    vi.useFakeTimers();
    const doc = reopenedPair(action);
    const reverse = action.startsWith('reverse');
    const owner = reverse ? 'two' : 'one',
      target = reverse ? 'one' : 'two';
    const { fire, active, write, capture } = mount(doc, undefined, mode);
    await capture();
    const t = mode === 'capture' ? 40 : 0;
    const row = (name: string, start: number, end: number) => [
      name,
      t + start - (name === 'one' ? 0.5 : 0),
      t + end,
    ];
    if (action.endsWith('start')) {
      await fire('peer', 2, reverse);
      expect(active()).toEqual(['peer']);
      await fire('peer', 3, !reverse);
      await fire('initiator', 4, !reverse);
      expect([...active()].sort()).toEqual(['initiator', 'peer']);
      await fire('initiator', 5, reverse);
      expect(active()).toEqual(['peer']);
      await fire('peer', 6, reverse);
      expect(write.mock.calls.map((c) => c.slice(0, 3))).toEqual([
        row(target, 2, 3),
        row(owner, 4, 5),
        row(target, 4, 6),
      ]);
    } else {
      await fire('initiator', 2, reverse);
      await fire('peer', 3, !reverse);
      expect([...active()].sort()).toEqual(['initiator', 'peer']);
      await fire('initiator', 4, !reverse);
      expect(active()).toEqual(['peer']);
      await fire('initiator', 5, reverse);
      expect(active()).toEqual(['initiator']);
      await fire('initiator', 6, !reverse);
      expect(write.mock.calls.map((c) => c.slice(0, 3))).toEqual([
        row(owner, 2, 4),
        row(target, 3, 5),
        row(owner, 5, 6),
      ]);
    }
    expect(active()).toEqual([]);
  });
  it(
    'activates a label on the new interval and never the code on manual label press on ' +
      mode,
    async () => {
      vi.useFakeTimers();
      const doc = reopenedPair('label-after');
      const { fire, active, write, capture } = mount(doc, undefined, mode);
      const t = mode === 'capture' ? 40 : 0;
      await capture();
      await fire('peer', 1, true);
      expect(active()).toEqual([]);
      expect(write).not.toHaveBeenCalled();
      for (const key of [false, true]) {
        await fire('initiator', key ? 5 : 2, key);
        expect(active()).toEqual(['initiator']);
        await fire('initiator', key ? 7 : 4, !key);
        expect(active()).toEqual([]);
      }
      expect(write.mock.calls.map((c) => [...c.slice(0, 3), c[6]])).toEqual(
        [2, 5].map((a) => [
          'one',
          t + a - 0.5,
          t + a + 2,
          [{ group: 'normal group', name: 'normal' }],
        ]),
      );
      doc.buttonLinks!.push({
        type: 'exclusive',
        id: 'shadow',
        fromButtonId: 'peer',
        toButtonId: 'initiator',
      });
      expect(isCodeWindowFilePayload(createCodeWindowFilePayload(doc))).toBe(
        false,
      );
    },
  );
  it.each(['restrict', 'label-stop'] as const)(
    'label pair %s on ' + mode,
    async (action) => {
      vi.useFakeTimers();
      const doc = reopenedPair(action);
      const { fire, active, write, capture } = mount(doc, undefined, mode);
      const t = mode === 'capture' ? 40 : 0;
      await capture();
      await fire('initiator', 1, false);
      expect(active()).toEqual([]);
      expect(write).not.toHaveBeenCalled();
      await fire('peer', 2, false);
      await fire('initiator', 3, true);
      if (action === 'restrict') {
        expect(active()).toEqual(['peer']);
        await fire('peer', 4, true);
      }
      expect(active()).toEqual([]);
      expect(write).toHaveBeenCalledTimes(1);
      expect(write.mock.calls[0].slice(0, 3)).toEqual([
        'one',
        t + 1.5,
        t + (action === 'restrict' ? 4 : 3),
      ]);
      expect(write.mock.calls[0][6]).toEqual([
        { group: 'normal group', name: 'normal' },
      ]);
    },
  );
}
it.each(['chain', 'cycle', 'duplicate'])(
  'rejects a copied start pair with an implicit %s',
  (reason) => {
    const doc = reopenedPair('start');
    doc.buttons.push({
      ...doc.buttons.at(-1)!,
      name: 'third',
      id: 'third',
      copiedShortcutEvent: undefined,
    });
    doc.buttonLinks!.push({
      type: 'start',
      id: 'extra',
      fromButtonId: reason === 'duplicate' ? 'initiator' : 'peer',
      toButtonId:
        reason === 'duplicate'
          ? 'peer'
          : reason === 'chain'
            ? 'third'
            : 'initiator',
    });
    expect(isCodeWindowFilePayload(createCodeWindowFilePayload(doc))).toBe(
      false,
    );
  },
);
it('does not reinterpret an activation as a label instruction or vice versa', () => {
  const { layout, first, edge } = possessionPairFixture(0);
  const ids = ['x', 'y', 'edge'] as const;
  expect(
    previewNativePair(layout, first, edge, ids, 'restrict'),
  ).toHaveProperty('reason');
  edge.to = layout.buttons[3].nativeOrigin!.ref;
  for (const op of [
    'start',
    'reverse-start',
    'exclusive',
    'deactivate',
  ] as const)
    expect(previewNativePair(layout, first, edge, ids, op)).toHaveProperty(
      'reason',
    );
  layout.buttons[3].nativeOrigin!.secondaryName = '';
  expect(
    previewNativePair(layout, first, edge, ids, 'label-stop'),
  ).toHaveProperty('reason');
});
