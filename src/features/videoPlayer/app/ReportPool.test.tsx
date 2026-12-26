// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ReportCard } from '../../../types/settings/codeWindowReport';
import type { ReportPackage } from '../../../types/ipc/reportPackage';
import { poolRates, ReportPool } from './ReportPool';

afterEach(cleanup);
const hit = { group: 'Result', name: 'Won' };
const card: ReportCard = {
  id: 'rate',
  title: 'Won',
  width: 1,
  definition: { row: 'Set', population: 'row', success: [hit], eligible: [] },
};
function sample(hits: number, total: number, offset: number, media = true) {
  const t: ReportPackage['timelines'][number] = {
    name: 'Match',
    document: {
      version: 2,
      rows: [],
      instances: Array.from({ length: total }, (_, n) => ({
        actionName: 'Set',
        id: String(n),
        startTime: offset + n,
        endTime: offset + n + 1,
        memo: '',
        labels: n < hits ? [hit] : [],
      })),
    },
  };
  const pkg: ReportPackage = {
    title: 'Match',
    teams: [],
    timelines: [t],
    angles: media
      ? [
          {
            name: 'Main',
            clips: [
              { id: 'scene', source: 'movie.mp4', timelineStartSeconds: 0 },
            ],
            offsetSeconds: 0,
          },
        ]
      : [],
  };
  return { t, pkg, title: 'Match ' + offset };
}
it('pools actual label counts, preserving the package and timeline when IDs recur', () => {
  const options = [sample(6, 8, 0), sample(1, 4, 40)];
  const before = JSON.stringify(options);
  const preview = vi.fn();
  render(<ReportPool cards={[card]} options={options} preview={preview} />);
  expect(screen.getByText(/全タイムライン合計 7\/12 · 58.3%/)).toBeTruthy();
  fireEvent.click(
    screen.getByRole('button', { name: /Match 40 · 1\/4 の場面/ }),
  );
  expect(preview).toHaveBeenCalledWith(1, [
    expect.objectContaining({ id: '0', startTime: 40 }),
  ]);
  fireEvent.click(screen.getByRole('button', { name: /Match 0 の分母/ }));
  expect(preview.mock.calls[1][0]).toBe(0);
  expect(preview.mock.calls[1][1]).toHaveLength(8);
  expect(JSON.stringify(options)).toBe(before);
});
it('rejects ambiguous identity or unknown vocabulary; keeps non-video timelines in totals', () => {
  const a = sample(6, 8, 0),
    b = sample(1, 4, 40, false);
  expect(poolRates([a, b], card)).toMatchObject({
    hits: 7,
    total: 12,
    rows: [{ playable: true }, { playable: false }],
  });
  expect(poolRates([a, sample(0, 4, 40)], card)).toBeUndefined();
  b.t.document.instances[1].id = '0';
  expect(poolRates([a, b], card)).toBeUndefined();
});
