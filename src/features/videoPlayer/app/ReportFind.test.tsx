// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { it, afterEach, expect, vi } from 'vitest';
import type { ChartSource } from '../components/Controls/domain/aggregateChart';
import { ReportFind } from './ReportFind';
import { reportReel } from '../components/Controls/domain/reportReel';

afterEach(cleanup);
function match(title: string, n = 3): ChartSource {
  const t = {
    name: 'Same',
    document: {
      version: 2 as const,
      rows: [],
      instances: Array.from({ length: n }, (_, i) => ({
        id: String(i),
        startTime: i,
        endTime: i + 1,
        actionName: i === 2 ? 'Setup' : 'Set',
        memo: title,
        labels: [
          { group: 'Review', name: 'Won' },
          ...(i ? [] : [{ group: 'Result', name: 'Won' }]),
        ],
        reviewFlags: i ? [] : ['watch'],
      })),
    },
  };
  const camera = {
    name: 'main',
    clips: [{ id: 'clip', source: title + '.mp4', timelineStartSeconds: 0 }],
    offsetSeconds: 0,
  };
  return {
    title,
    t,
    pkg: {
      title,
      timelines: [t],
      teams: [],
      angles: [camera, { ...camera, name: 'other' }],
    },
  };
}
function open() {
  fireEvent.click(screen.getByRole('button', { name: '選択した試合を検索' }));
}
const count = () => screen.getByRole('status').textContent;
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

it('matches Find label logic across sources without combining same-named groups, angles or recurring IDs', () => {
  const options = [match('A'), match('B')];
  const before = JSON.stringify(options);
  const playAll = vi.fn();
  const { rerender } = render(
    <ReportFind options={options} playAll={playAll} />,
  );
  open();
  expect(count()).toContain('一致 6件');
  change('行名（完全一致）', 'Set');
  expect(count()).toContain('一致 4件');
  change('ラベルで絞り込み', '["Result","Won"]');
  expect(count()).toContain('一致 2件');
  fireEvent.click(screen.getAllByRole('checkbox')[0]);
  fireEvent.click(screen.getByLabelText('除外に変更 Result / Won'));
  expect(count()).toContain('一致 2件');
  change('AND 条件を追加 1', '["Review","Won"]');
  change('OR 条件を追加', '["Result","Won"]');
  expect(count()).toContain('一致 4件');
  change('行名・ラベル・ノートを検索', 'flag:watch');
  expect(count()).toContain('一致 2件');
  fireEvent.click(screen.getAllByRole('checkbox')[1]);
  fireEvent.click(screen.getByText('チェックした場面を連続再生'));
  const reel = reportReel(options, playAll.mock.calls[0][0]);
  expect(
    reel?.map((part) => [
      part.source.title,
      part.scenes.map((x) => [x.id, x.startTime, x.endTime]),
    ]),
  ).toEqual([
    ['A', [['0', 0, 1]]],
    ['B', [['0', 0, 1]]],
  ]);
  expect(JSON.stringify(options)).toBe(before);
  rerender(<ReportFind options={[...options]} playAll={playAll} />);
  expect(count()).toContain('一致 2件 · チェック済み 2件');
  expect(
    screen
      .getAllByRole('checkbox')
      .every((input) => (input as HTMLInputElement).checked),
  ).toBe(true);
  rerender(<ReportFind options={[options[1], options[0]]} playAll={playAll} />);
  expect(screen.queryByRole('status')).toBeNull();
  open();
  rerender(<ReportFind options={[match('A'), match('B')]} playAll={playAll} />);
  expect(screen.queryByRole('status')).toBeNull();
  open();
  expect(count()).toContain('チェック済み 0件');
});
it('keeps pages and media scoped, never dropping missing video or ambiguous IDs silently', () => {
  const a = match('A', 19),
    b = match('B', 2);
  b.pkg.angles = [];
  const playAll = vi.fn();
  const { rerender } = render(
    <ReportFind options={[a, b]} playAll={playAll} />,
  );
  open();
  expect(
    (screen.getByText('検索結果を連続再生') as HTMLButtonElement).disabled,
  ).toBe(true);
  expect(screen.getAllByRole('checkbox')).toHaveLength(20);
  fireEvent.click(screen.getAllByRole('checkbox')[18]);
  fireEvent.click(screen.getByText('次の検索結果'));
  expect((screen.getByRole('checkbox') as HTMLInputElement).disabled).toBe(
    true,
  );
  fireEvent.click(screen.getByText('チェックした場面を連続再生'));
  expect(playAll).toHaveBeenCalledWith([
    [expect.objectContaining({ id: '18' })],
    [],
  ]);
  const corrupt = match('B', 2);
  corrupt.t.document.instances[1].id = '0';
  rerender(<ReportFind options={[a, corrupt]} playAll={playAll} />);
  open();
  expect(screen.getByRole('alert').textContent).toContain('識別子');
  expect(screen.queryByRole('checkbox')).toBeNull();
});

it('distinguishes missing team data from a verified empty result in every source', () => {
  const options = [match('First'), match('Second')];
  options[0].pkg.teams = ['Town', 'East'];
  options[1].pkg.teams = [];
  const codes = new Map([['side', {
    id:'side', type:'action' as const, name:'${Team1} Set',
    x:0, y:0, width:80, height:32,
  }]]);
  render(<ReportFind options={options} codes={codes} playAll={vi.fn()}/>);
  open();
  fireEvent.mouseDown(screen.getByRole('combobox',{name:'行の参照元'}));
  fireEvent.click(screen.getByRole('option',{name:/Set · side/}));
  expect(count()).toContain('検索不可');
  expect(screen.queryByText(/一致 0件/)).toBeNull();
  for (const label of ['First','Second']) {
    expect(screen.getByRole('group',{name:label+' の検索結果'}).textContent).toContain('検索不可');
  }
  fireEvent.click(screen.getByText('条件を消去'));
  change('行名（完全一致）','No match');
  expect(count()).toContain('一致 0件');
});

it('requires a choice for an extra camera without multiplying results or changing the other match', async () => {
  const a = match('A', 1),
    b = match('B', 1);
  a.pkg.selectionKey = 'a';
  b.pkg.selectionKey = 'b';
  b.pkg.angles.push({ ...b.pkg.angles[0], name: 'close' });
  const send = vi.fn().mockResolvedValue('cancelled');
  vi.stubGlobal('electronAPI', { sendReportSelection: send });
  try {
    render(<ReportFind options={[a, b]} playAll={vi.fn()} />);
    open();
    for (const box of screen.getAllByRole('checkbox')) fireEvent.click(box);
    expect(count()).toContain('一致 2件 · チェック済み 2件');
    const add = screen.getByText(
      'チェックした場面をPlaylistに追加',
    ) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    expect(screen.queryByLabelText('A の主映像')).toBeNull();
    change('B の主映像', '2');
    change('B の副映像', '0');
    expect(add.disabled).toBe(false);
    fireEvent.click(add);
    await screen.findByText('追加をキャンセルしました。');
    expect(send).toHaveBeenCalledWith([
      { selectionKey: 'a', timeline: 0, ids: ['0'] },
      { selectionKey: 'b', timeline: 0, ids: ['0'], angleIndices: [2, 0] },
    ]);
    expect(count()).toContain('チェック済み 2件');
    change('A の保存映像', '1');
    fireEvent.click(add);
    await screen.findByText('追加をキャンセルしました。');
    expect(send).toHaveBeenLastCalledWith([
      { selectionKey: 'a', timeline: 0, ids: ['0'], angleIndices: [1] },
      { selectionKey: 'b', timeline: 0, ids: ['0'], angleIndices: [2, 0] },
    ]);
    change('A の保存映像', '0,1');
    change('B の主映像', '');
    expect(add.disabled).toBe(true);
  } finally {
    vi.unstubAllGlobals();
  }
});

it('freezes the reviewed search set until confirmation and distinguishes matches even for equal scene IDs', async () => {
  const a = match('A', 1),
    b = match('B', 1);
  a.pkg.selectionKey = 'first';
  b.pkg.selectionKey = 'second';
  let finish: (answer: string) => void = () => {};
  const send = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValue('cancelled');
  const play = vi.fn();
  vi.stubGlobal('electronAPI', { sendReportSelection: send });
  try {
    render(<ReportFind options={[a, b]} playAll={play} />);
    open();
    const [first, second] = screen.getAllByRole('checkbox');
    fireEvent.click(first);
    const add = screen.getByText(
      'チェックした場面をPlaylistに追加',
    ) as HTMLButtonElement;
    fireEvent.click(add);
    fireEvent.click(second);
    fireEvent.click(screen.getByText('チェックを解除'));
    fireEvent.click(screen.getByText('チェックした場面を連続再生'));
    fireEvent.click(screen.getByText('試合横断検索を閉じる'));
    expect(count()).toContain('チェック済み 1件');
    expect(play).not.toHaveBeenCalled();
    finish('sent');
    await screen.findByText(/Playlistに送信しました/);
    fireEvent.click(first);
    fireEvent.click(first);
    expect(add.disabled).toBe(true);
    fireEvent.click(first);
    fireEvent.click(second);
    expect(add.disabled).toBe(false);
    fireEvent.click(add);
    await screen.findByText(/追加をキャンセル/);
    expect(send).toHaveBeenLastCalledWith([
      { selectionKey: 'second', timeline: 0, ids: ['0'] },
    ]);
    fireEvent.click(second);
    fireEvent.click(first);
    expect(add.disabled).toBe(true);
    expect(send).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
  }
});
