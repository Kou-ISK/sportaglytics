import { expect, it } from 'vitest';
import { evaluateLabelRate, type LabelRateDefinition } from './labelRate';
import type { TimelineData } from '../../types/timeline/core';

const label = (name: string, group = '結果') => ({ group, name });
const scene = (
  id: string,
  row: string,
  index: number,
  ...labels: ReturnType<typeof label>[]
): TimelineData => ({
  id,
  actionName: row,
  startTime: index * 2,
  endTime: index * 2 + 1,
  memo: '',
  labels,
});
const eligible = ['勝ち', '相手反則', '負け', '自チーム反則'].map((name) =>
  label(name),
);
const definition: LabelRateDefinition = {
  row: 'スクラム',
  population: 'outcomes',
  eligible,
  success: eligible.slice(0, 2),
};
const clips = Array.from({ length: 10 }, (_, index) =>
  scene(
    'clip-' + index,
    'スクラム',
    index,
    ...(eligible[index]
      ? [eligible[index], eligible[index]]
      : [label('勝ち', '他')]),
  ),
);

it('shares exact scene identity, ranges, group and timeline order between success and evidence', () => {
  const result = evaluateLabelRate([...clips, clips[0]], definition);
  expect(result.state).toBe('ready');
  expect(result.denominator).toEqual(clips.slice(0, 4));
  expect(result.numerator).toEqual(clips.slice(0, 2));
  expect(result.numerator[1]).toBe(clips[1]);
});

it('takes the full row for AND conditions and keeps empty and zero distinct', () => {
  const other = scene('other', '他', 8, label('勝ち'), label('前方', '位置'));
  const rows = Array.from({ length: 10 }, (_, i) =>
    scene(
      'line-' + i,
      'ラインアウト',
      i,
      label('勝ち'),
      label(i % 2 ? '後方' : '前方', '位置'),
    ),
  );
  const all: LabelRateDefinition = {
    row: 'ラインアウト',
    population: 'row',
    eligible: [],
    success: [label('勝ち'), label('前方', '位置')],
  };
  expect(evaluateLabelRate(rows, all).numerator).toEqual(
    rows.filter((_, i) => i % 2 === 0),
  );
  expect(evaluateLabelRate(rows, all).denominator).toEqual(rows);
  const loss = clips
    .slice(2, 4)
    .map((c) => ({ ...c, actionName: '他のスクラム' }));
  expect(
    evaluateLabelRate([...clips, ...loss], {
      ...definition,
      row: '他のスクラム',
    }),
  ).toEqual({ state: 'ready', denominator: loss, numerator: [] });
  expect(evaluateLabelRate([other], all, ['ラインアウト']).state).toBe('empty');
  expect(evaluateLabelRate([other], all).state).toBe('unmapped');
  expect(evaluateLabelRate([other], { ...all, row: '' }).state).toBe(
    'unconfigured',
  );
  expect(
    evaluateLabelRate(rows, { ...all, success: [label('前方', '別名')] }).state,
  ).toBe('unmapped');
});
