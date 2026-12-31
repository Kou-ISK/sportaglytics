// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { it, afterEach, expect, vi } from 'vitest';
import { ReportReelSelection } from './ReportReelSelection';
import type { ReportPackage } from '../../../types/ipc/reportPackage';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(angle?: number) {
  const pkg: ReportPackage = {
    title: 'One',
    selectionKey: 'owned',
    teams: [],
    angles: ['near', 'far', 'side'].map((name) => ({
      name,
      offsetSeconds: 0,
      clips: [{ id: name, source: name, timelineStartSeconds: 0 }],
    })),
    timelines: [0, 1].map((i) => ({
      name: 'Half',
      document: {
        version: 2,
        rows: [],
        instances: Array.from({ length: i ? 1 : 20 }, (_, j) => ({
          actionName: 'Set',
          startTime: j,
          endTime: j + 1,
          id: String(j),
          memo: 'note',
          labels: [{ name: 'Value', group: 'G' }],
          reviewFlags: j ? [] : ['Check'],
        })),
      },
    })),
  };
  const parts = pkg.timelines.map((t, i) => ({
    source: { pkg, t, title: 'Game ' + i },
    scenes: t.document.instances,
  }));
  const close = vi.fn();
  const before = JSON.stringify(pkg);
  render(
    <ReportReelSelection
      parts={parts}
      angle={angle}
      part={1}
      index={0}
      close={close}
    />,
  );
  return { pkg, close, before };
}

it('keeps the exact current slot and flagged scenes across pages and shares a camera pair only within the same match', async () => {
  const send = vi
    .fn()
    .mockResolvedValueOnce('cancelled')
    .mockResolvedValueOnce('sent');
  vi.stubGlobal('electronAPI', { sendReportSelection: send });
  const { pkg, before } = setup();
  const add = screen.getByText(
    'チェックした場面をPlaylistに追加',
  ) as HTMLButtonElement;
  expect(screen.getByRole('status').textContent).toContain('1 / 21');
  expect(
    (
      screen.getByRole('checkbox', {
        name: /Game 1.*表示中/,
      }) as HTMLInputElement
    ).checked,
  ).toBe(true);
  fireEvent.click(screen.getByText('全件を選択'));
  expect(screen.getByRole('status').textContent).toContain('21 / 21');
  fireEvent.click(screen.getByText('選択を解除'));
  expect(add.disabled).toBe(true);
  fireEvent.click(screen.getByText('フラグありのみ'));
  expect(screen.getByRole('status').textContent).toContain('2 / 21');
  fireEvent.click(screen.getByText('前のページ'));
  expect(screen.getAllByRole('checkbox')).toHaveLength(20);
  expect(add.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Game 0 の主映像'), {
    target: { value: '2' },
  });
  fireEvent.change(screen.getByLabelText('Game 0 の副映像'), {
    target: { value: '0' },
  });
  fireEvent.click(add);
  await screen.findByText('追加をキャンセルしました。');
  expect(send).toHaveBeenCalledWith(
    [0, 1].map((timeline) => ({
      selectionKey: 'owned',
      timeline,
      ids: ['0'],
      angleIndices: [2, 0],
    })),
  );
  fireEvent.click(screen.getByText('表示中のみ'));
  fireEvent.click(add);
  await screen.findByText(/Playlistに送信しました/);
  expect(send).toHaveBeenLastCalledWith([
    { selectionKey: 'owned', timeline: 1, ids: ['0'], angleIndices: [2, 0] },
  ]);
  expect(add.disabled).toBe(true);
  fireEvent.click(screen.getByText('表示中のみ'));
  expect(add.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('Game 1 の副映像'), {
    target: { value: '1' },
  });
  expect(add.disabled).toBe(false);
  fireEvent.change(screen.getByLabelText('Game 1 の副映像'), {
    target: { value: '0' },
  });
  expect(add.disabled).toBe(true);
  expect(send).toHaveBeenCalledTimes(2);
  expect(JSON.stringify(pkg)).toBe(before);
});
it('prevents changing the approved set, closing or double submission during confirmation', async () => {
  let finish: (result: string) => void = () => {};
  const send = vi.fn(
    () =>
      new Promise<string>((resolve) => {
        finish = resolve;
      }),
  );
  vi.stubGlobal('electronAPI', { sendReportSelection: send });
  const { close } = setup();
  fireEvent.change(screen.getByLabelText('Game 1 の主映像'), {
    target: { value: '1' },
  });
  const add = screen.getByText('チェックした場面をPlaylistに追加');
  fireEvent.click(add);
  fireEvent.click(add);
  fireEvent.click(screen.getByRole('checkbox'));
  fireEvent.change(screen.getByLabelText('Game 1 の主映像'), {
    target: { value: '0' },
  });
  expect(
    (screen.getByLabelText('Game 1 の主映像') as HTMLSelectElement).value,
  ).toBe('1');
  fireEvent.click(screen.getByText('全件を選択'));
  fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
  expect(close).not.toHaveBeenCalled();
  expect(screen.getByRole('status').textContent).toContain('1 / 21');
  expect(send).toHaveBeenCalledTimes(1);
  finish('unavailable');
  await screen.findByRole('alert');
  fireEvent.click(screen.getByText('映像に戻る'));
  expect(close).toHaveBeenCalledOnce();
});

it('takes the viewed angle only on explicit request, across both timelines in the same match', async () => {
  const send = vi.fn().mockResolvedValue('sent');
  vi.stubGlobal('electronAPI', { sendReportSelection: send });
  setup(2);
  fireEvent.click(screen.getByText('フラグありのみ'));
  fireEvent.click(screen.getByText(/表示したアングルのみ使う/));
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('チェックした場面をPlaylistに追加'));
  await screen.findByText(/Playlistに送信しました/);
  expect(send).toHaveBeenCalledWith(
    [0, 1].map((timeline) => ({
      selectionKey: 'owned',
      timeline,
      ids: ['0'],
      angleIndices: [2],
    })),
  );
});
