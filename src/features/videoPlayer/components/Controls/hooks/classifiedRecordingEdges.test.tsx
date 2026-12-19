// @vitest-environment jsdom
import React, { createRef } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import archives from '../../../../../../electron/src/testing/timer-controls.synthetic.json';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import type { CodingPanelWindowCommand } from '../../../../../types/ipc/codingPanelWindow';
import type { CaptureSnapshot } from '../../../../../types/liveCapture';
import type { CodeWindowButton } from '../../../../../types/settings/coreTypes';
import { useCodeWindowRecordingKeys } from '../../../app/useCodeWindowRecordingKeys';
import { CustomCodeLayout } from '../CustomCodeLayout';
import * as recording from '../domain/nativeRecordingEdges';
import type { ClassifiedEdge } from '../domain/nativeRecordingEdges';
import { isCodeWindowFilePayload } from '../gateways/codeWindowRuntimeFileGateway';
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
      const byId = (id: string) =>
        layout.buttons.find((b) => b.scriptIdentifier === id)!;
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
      vi.spyOn(recording, 'resolveRecordingLayout').mockImplementation(
        (document, active) => resolve(document, active, proof),
      );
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
      vi.stubGlobal('electronAPI', { liveCapture: { getState } });
      const write = vi.fn();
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
        });
      renderHook(() => useCodeWindowRecordingKeys(buttons, [], send, false));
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
        const key = byId(id).nativeOrigin!.shortcut!.keys;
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
      const expected: [string, number, number][] = [];
      for (const input of ['pointer', 'keyboard']) {
        const fire = async (id: string, time: number) => {
          await advance(time);
          rerender(canvas());
          if (input === 'pointer') click(id);
          else expect(press(id)).toBe(false);
        };
        const offset = input === 'pointer' ? 0 : 10;
        const t = offset + (mode === 'capture' ? 40 : 0);
        if (effect === 'activate') {
          await fire(a, offset + 2);
          expect(active()).toContain(to.id);
          if (source === 'code') {
            await fire(a, offset + 3);
            expected.push([from.name, t + 2, t + 3]);
          } else {
            // A duplicate activation must not toggle or reset the target.
            await fire(a, offset + 3);
          }
          expect(active()).toEqual([to.id]);
          await fire(b, offset + 6);
          expected.push([to.name, t + 2, t + 6]);
        } else {
          await fire(b, offset + 2);
          expect(active()).toEqual([to.id]);
          await fire(a, offset + 4);
          expected.push([to.name, t + 2, t + 4]);
          if (source === 'code') {
            expect(active()).toEqual([from.id]);
            if (effect === 'exclusive') {
              await fire(b, offset + 5);
              expect(active()).toEqual([to.id]);
              await fire(b, offset + 8);
              expected.push([from.name, t + 4, t + 5], [to.name, t + 5, t + 8]);
            } else {
              await fire(a, offset + 7);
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
