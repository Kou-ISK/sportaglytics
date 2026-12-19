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
import { resolveScriptedLayout } from '../domain/scriptedLayout';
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
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const cases = [
  ['opacity', [], ['C1', 'C2']],
  ['baseline', [], ['C1', 'C2']],
  ['codes', ['C1', 'C2', 400], []],
  ['first', ['T1', 'C2', 400], ['C1']],
  ['second', ['T2', 'C2', 81], ['C1']],
  ['reversed', ['C2', 'T2', 81], ['C1']],
] as const;

// The fixture IDs describe an experiment. No archived number is inferred to
// mean Toggle, activation, or deactivation. Only the two code kinds are known.
for (const [variant, edge, usable] of cases) {
  it.each(['recorded', 'delayed', 'capture'])(
    'isolates timer control ' + variant + ' with the %s clock',
    async (mode) => {
      vi.useFakeTimers();
      const bytes = Buffer.from(archives[variant], 'base64');
      const draft = makeNativeDraft(bytes, 'Synthetic');
      const archived = JSON.stringify(draft);
      const reopened: unknown = JSON.parse(archived);
      if (!isCodeWindowFilePayload(reopened))
        throw Error('Invalid working copy');
      const layout = mode === 'recorded' ? draft.layout : reopened.layout;
      const opacity = variant === 'opacity';
      const ids = ['C1', 'C2', 'T1', 'T2'];
      const byId = (id: string) =>
        layout.buttons.find((b) => b.scriptIdentifier === id)!;
      expect(layout.buttons.map((b) => b.name)).toEqual(
        [...ids.map(() => 'Same row'), ...(opacity ? ['Pass'] : [])],
      );
      expect(layout.buttons.map((b) => b.nativeOrigin?.role)).toEqual([
        'code',
        'code',
        'unsupported',
        'unsupported',
        ...(opacity ? ['label'] : []),
      ]);
      const fromRef = (ref: number) =>
        layout.buttons.find((b) => b.nativeOrigin?.ref === ref)
          ?.scriptIdentifier;
      expect(
        layout.nativeDraft?.links.map((link) => [
          fromRef(link.from),
          fromRef(link.to),
          link.kind,
        ]),
      ).toEqual(edge.length ? [edge] : []);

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
      const buttons: CodeWindowButton[] = changed.mock.lastCall?.[0].buttons;
      expect(buttons.map((b) => b.scriptIdentifier)).toEqual(
        opacity ? [...usable, 'L'] : usable,
      );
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
      const blocked = ids.filter(
        (id) => !buttons.some((b) => b.scriptIdentifier === id),
      );
      const checkBlocked = () => {
        rerender(canvas());
        for (const id of blocked) {
          const previous = [...active()];
          click(id);
          expect(active()).toEqual(previous);
          expect(press(id)).toBe(true);
          expect(active()).toEqual(previous);
          // A stale command already in transit must also be harmless.
          act(() => send(byId(id)));
          expect(active()).toEqual(previous);
        }
      };
      const advance = async (time: number) => {
        session.elapsedSeconds = time + 40;
        controller.rerender(mode === 'capture' ? 1 : time);
        await act(async () => vi.advanceTimersByTimeAsync(200));
      };
      const checkOpacity = (expected: string) => {
        rerender(canvas());
        const label = container.querySelector(
          '[data-code-window-button="' + byId('L').id + '"]',
        )!;
        expect(getComputedStyle(label).opacity).toBe(expected);
      };
      if (opacity) checkOpacity('0.4');
      checkBlocked();
      expect(write).not.toHaveBeenCalled();
      const shift = mode === 'capture' ? 40 : 0;
      for (const [index, id] of usable.entries()) {
        const start = 4 + index * 5;
        await advance(start);
        rerender(canvas());
        click(id);
        expect(active()).toEqual([byId(id).id]);
        await advance(start + 1);
        if (opacity) {
          // C2 shares C1's exact display name. A dim label remains usable.
          checkOpacity(id === 'C1' ? '1' : '0.4');
          if (id === 'C1') click('L');
          else expect(press('L')).toBe(false);
        }
        checkBlocked();
        expect(write).toHaveBeenCalledTimes(index);
        await advance(start + 3);
        expect(press(id)).toBe(false);
        expect(active()).toEqual([]);
        if (opacity) {
          checkOpacity('0.4');
          expect(write.mock.calls[index][6]).toEqual([{ group: 'Play', name: 'Pass' }]);
        }
        expect(write.mock.calls[index].slice(0, 3)).toEqual([
          'Same row',
          start + shift,
          start + shift + 3,
        ]);
      }
      checkBlocked();
      expect(write).toHaveBeenCalledTimes(usable.length);
      expect(getState.mock.calls.length > 0).toBe(mode === 'capture');
      expect(JSON.stringify({ ...draft, layout })).toBe(archived);
      expect(bytes.toString('base64')).toBe(archives[variant]);
    },
  );
}

it('keeps unresolved opacity programs out of the available labels', () => {
  const { layout } = makeNativeDraft(Buffer.from(archives.opacity, 'base64'), 'Synthetic');
  const [code, other, unknown, , label] = layout.buttons;
  const script = label.scriptSource!;
  const edge = (target: CodeWindowButton) => ({
    ref: 800,
    from: target.nativeOrigin!.ref,
    to: other.nativeOrigin!.ref,
    kind: 400,
    unresolved: false,
  });
  for (const [operand, source, links] of [
    [code, script.replace('C1', 'missing'), []],
    [code, script.replace('C1', unknown.scriptIdentifier!), []],
    [{ ...code, scriptSource: 'SHOW "x"' }, script, []],
    [{ ...code, scriptIdentifier: 'C2' }, script.replace('C1', 'C2'), []],
    [{ ...code, type: 'action' as const }, script, []],
    [code, script, [edge(code)]],
    [code, script, [edge(label)]],
    [code, script.replace('40', '0'), []],
    [code, script.replace('100', '101'), []],
    [code, script.replace('40', '2.5'), []],
    [code, script.replace('button opacity 40', 'RENAME "bad"'), []],
    [code, script + '\nSHOW "bad"', []],
    [code, 'SHOW "bad"\n' + script, []],
  ] as const) {
    const candidate = {
      ...layout,
      buttons: [operand, other, unknown, { ...label, scriptSource: source }],
      nativeDraft: { ...layout.nativeDraft!, links: [...links] },
    };
    for (const active of [[], [code.id]]) {
      const result = resolveScriptedLayout(candidate, true, active);
      expect(result.unavailable.has(label.id)).toBe(true);
      expect(result.statuses.get(label.id)?.status).not.toBe('resolved');
    }
  }
});
