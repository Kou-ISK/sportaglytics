import { it, expect } from 'vitest';
import { reportProjection } from '../components/Controls/domain/reportProjection';
import type { CodeWindowLayout } from '../../../types/settings/coreTypes';
import {
  commonTeams,
  alignTeams,
  codeRow,
  reportCodes,
} from './reportCodeRows';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from '../components/Controls/gateways/codeWindowRuntimeFileGateway';
import { poolRates } from './ReportPool';
import type { ChartSource } from '../components/Controls/domain/aggregateChart';

const make = (id: string, name: string, y: number) => ({
  id,
  name,
  type: 'action' as const,
  x: 1,
  y,
  width: 100,
  height: 30,
});
const layout: CodeWindowLayout = {
  id: 'report',
  name: 'Report',
  canvasWidth: 320,
  canvasHeight: 480,
  buttons: [
    { ...make('a', '${Team1}', 0), scriptIdentifier: 'name-a' },
    { ...make('b', 'Team2 Set', 40), scriptIdentifier: 'name-b' },
    {
      ...make('set', 'Old title', 80),
      scriptSource: '$side = BUTTON NAME #"name-a"\nRENAME $side + " Set"',
    },
    { ...make('bad', 'Old title', 120), scriptSource: 'RENAME #"missing"' },
  ],
};
const hit = { group: 'Outcome', name: 'Won' },
  miss = { ...hit, name: 'Lost' };
const card = {
  id: 'ratio',
  title: 'Rate',
  width: 1 as const,
  definition: {
    row: '',
    rowButtonId: 'set',
    population: 'outcomes' as const,
    eligible: [hit, miss],
    success: [hit],
    mappingConfirmed: true as const,
  },
};
function match(teams: string[], index: number): ChartSource {
  const t = {
    name: 'Timeline',
    document: {
      version: 2 as const,
      rows: [],
      instances: [
        hit,
        miss,
        ...(index ? [miss, miss] : [{ ...hit, name: 'Unknown' }]),
      ].map((l, n) => ({
        id: String(n),
        actionName: 'North Set',
        startTime: n,
        endTime: n + 1,
        labels: [l],
        memo: '',
      })),
    },
  };
  return {
    title: 'Match',
    pkg: { teams, angles: [], timelines: [t], title: 'Match' },
    t,
  };
}
it('resolves BUTTON NAME and RENAME before the source-specific substitutions', () => {
  const codes = reportCodes(reportProjection(layout));
  expect(codeRow(codes, 'set', ['South', 'East'])).toBe('South Set');
  expect(codeRow(codes, 'b', ['South', 'East'])).toBe('East Set');
  expect(codeRow(codes, 'bad', ['South', 'East'])).toBeUndefined();
  expect(codeRow(codes, 'set', [])).toBeUndefined();
  const [a, b] = [match(['North', 'South'], 0), match(['East', 'North'], 1)];
  const before = JSON.stringify([a, b]);
  expect(commonTeams([a, b])).toEqual(['North']);
  expect(poolRates([a, b], card, codes)).toBeUndefined();
  const aligned = alignTeams([a, b], 'North');
  expect(poolRates(aligned, card, codes)).toMatchObject({ hits: 2, total: 6 });
  expect(
    poolRates(
      aligned,
      { ...card, definition: { ...card.definition, population: 'row' } },
      codes,
    ),
  ).toMatchObject({ hits: 2, total: 7 });
  expect(JSON.stringify([a, b])).toBe(before);
  expect(commonTeams([a, match(['North', 'North'], 0)])).toEqual([]);
  expect(poolRates(aligned, card, new Map())).toBeUndefined();
});
it('persists an explicit code binding without treating old literal row names as references', () => {
  const doc = createCodeWindowFilePayload({
    ...layout,
    report: { cards: [card] },
  });
  expect(doc.version).toBe(14);
  expect(isCodeWindowFilePayload(JSON.parse(JSON.stringify(doc)))).toBe(true);
  expect(isCodeWindowFilePayload({ ...doc, version: 13 })).toBe(false);
  expect(
    isCodeWindowFilePayload({
      ...doc,
      layout: {
        ...doc.layout,
        report: {
          cards: [
            { ...card, definition: { ...card.definition, row: 'fallback' } },
          ],
        },
      },
    }),
  ).toBe(false);
  const old = createCodeWindowFilePayload({
    ...layout,
    report: {
      cards: [
        {
          ...card,
          definition: {
            ...card.definition,
            rowButtonId: undefined,
            row: 'Team1 Set',
          },
        },
      ],
    },
  });
  expect(old.version).toBe(5);
  expect(isCodeWindowFilePayload(old)).toBe(true);
});
