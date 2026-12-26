import { readFileSync } from 'node:fs';
import { it, expect } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import { collectInstanceCounts, matchesCount } from '../domain/instanceCounts';
import { collectReportMetrics } from '../domain/reportMetrics';
import { liveCountColor } from '../domain/countColorBindings';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from './codeWindowRuntimeFileGateway';

const open = (name = 'instance-count'): CodeWindowLayout =>
  makeNativeDraft(
    Buffer.from(
      readFileSync(
        'electron/src/sportscodeWindow/' + name + '.synthetic.b64',
        'utf8',
      ),
      'base64',
    ),
    'Example',
  ).layout;
const find = (layout: CodeWindowLayout, id: string) =>
  layout.buttons.find((b) => b.scriptIdentifier === id)!;
const scenes = (a: number, b: number) =>
  Array.from({ length: a + b }, (_, i) => ({
    id: 'item-' + i,
    actionName: i < a ? 'Scrum' : 'Checks',
    startTime: i,
    endTime: i + 1,
    labels: [{ name: 'Tag' }, { name: 'Tag' }],
    memo: 'Keep',
  }));

it('projects the same two persisted counts in Code and Report without a new recording role', () => {
  const layout = open();
  const before = structuredClone(layout);
  const copy: unknown = JSON.parse(
    JSON.stringify(createCodeWindowFilePayload(layout)),
  );
  if (!isCodeWindowFilePayload(copy)) throw Error('save');
  const id = find(layout, 'rate').id;
  for (const doc of [layout, copy.layout]) {
    const projection = resolveRecordingLayout(doc);
    const rate = projection.metrics?.get(id);
    expect(rate?.countColor).toBeDefined();
    expect(projection.unavailable.has(id)).toBe(true);
    expect(find(projection.layout!, 'rate')).toMatchObject({ type: 'native' });
    expect(liveCountColor(rate, new Map())).toEqual({
      display: '未接続',
      value: null,
    });
    for (const [a, b, display, fill] of [
      [0, 0, '分母なし', 'transparent'],
      [0, 1, '分母なし', undefined],
      [3, 0, '0%', 'rgb(204, 0, 0)'],
      [5, 3, '60%', 'rgb(255, 204, 0)'],
      [3, 2, '67%', 'rgb(255, 204, 0)'],
      [100, 79, '79%', 'transparent'],
      [250, 199, '80%', 'transparent'],
      [5, 4, '80%', 'rgb(0, 153, 0)'],
      [2, 3, '150%', 'rgb(0, 153, 0)'],
    ] as const) {
      const rows = scenes(a, b);
      const counts = collectInstanceCounts(projection, rows, {
        team1Name: '',
        team2Name: '',
      });
      const live = liveCountColor(
        rate,
        new Map(counts.map((c) => [c.buttonId, c.count])),
      );
      const report = collectReportMetrics(projection, rows).find(
        (r) => r.buttonId === id,
      )!;
      expect(live?.display).toBe(display);
      expect(live?.fill).toBe(fill);
      expect(report.display).toBe(display);
      expect(report.fill).toBe(fill);
      expect(
        report.inputs.map((input) =>
          rows
            .filter((item) => matchesCount(item, input))
            .map((item) => item.id),
        ),
      ).toEqual([
        rows.slice(0, a).map((r) => r.id),
        rows.slice(a).map((r) => r.id),
      ]);
    }
  }
  expect(layout).toEqual(before);
});
it('follows the file after changing IDs, names, timing, saved thresholds and order', () => {
  const layout = open();
  const code = find(layout, 'counter0');
  code.name = 'Result';
  code.scriptIdentifier = 'other21';
  code.nativeOrigin!.sourceTiming = {
    customLeadEnabled: true,
    customLeadSeconds: 0.75,
    lagEnabled: true,
    lagSeconds: 2,
    lagReactive: true,
  };
  const panel = find(layout, 'rate');
  panel.scriptSource = panel
    .scriptSource!.replace('counter0', 'other21')
    .replace('>= 80', '>= 65')
    .replace('< 79', '< 65');
  layout.buttons.reverse();
  const projection = resolveRecordingLayout(layout);
  expect(find(projection.layout!, 'other21')).toMatchObject({
    leadTimeSeconds: 0.75,
    lagTimeSeconds: 2,
    extendOnRepeat: true,
  });
  const result = collectReportMetrics(
    projection,
    scenes(3, 2).map((r) =>
      r.actionName === 'Checks' ? { ...r, actionName: 'Result' } : r,
    ),
  ).find((r) => r.buttonId === panel.id);
  expect(result).toMatchObject({ display: '67%', fill: 'rgb(0, 153, 0)' });
});
it('rejects any uncertain branch, disconnected endpoint or ineligible data source as a whole', () => {
  const check = (edit: (l: CodeWindowLayout) => void) => {
    const layout = open();
    const id = find(layout, 'rate').id;
    edit(layout);
    const result = resolveRecordingLayout(layout);
    expect(result.metrics?.has(id)).toBe(false);
    expect(result.unavailable.has(id)).toBe(true);
    expect(result.unavailable.has(find(layout, 'counter1').id)).toBe(false);
  };
  for (const [from, to] of [
    ['>= 80', '>= 78'],
    ['>= 60', '>= 59'],
    ['< 79', '<= 79'],
    ['< 60', '< 0'],
    ['$b / $a', '$a / $b'],
    ['$r >= 80', '$a >= 80'],
    ['above', 'missing'],
    ['initial', 'below'],
    ['counter0', 'counter2'],
    ['* 100', '* 10'],
    ['and $b', 'and $a'],
    ['ROUND', 'UNKNOWN'],
    ["#'above'", 'url(unknown)'],
  ])
    check((l) => {
      const c = find(l, 'rate');
      c.scriptSource = c.scriptSource!.replace(from, to);
    });
  check((l) => {
    find(l, 'rate').scriptSource += '\nUNKNOWN "action"';
  });
  check((l) => {
    find(l, 'above').scriptSource = 'SHOW "other"';
  });
  check((l) => {
    find(l, 'middle').nativeOrigin!.appearance!.fill!.a = 0.5;
  });
  check((l) => {
    find(l, 'counter2').scriptIdentifier = 'initial';
  });
  check((l) => {
    find(l, 'counter2').scriptIdentifier = 'baseRow';
  });
  check((l) => {
    find(l, 'baseRow').nativeOrigin!.sourceTiming = { lagEnabled: true };
  });
  check((l) => {
    find(l, 'baseRow').scriptSource = 'RENAME "Other"';
  });
  for (const ref of ['above', 'baseRow', 'rate']) {
    check((l) => {
      l.nativeDraft!.links[0].to = find(l, ref).nativeOrigin!.ref;
    });
  }
});
it('derives the same live indicator for the manual and timed recording archive', () => {
  const doc = open('state-text');
  const layout = resolveRecordingLayout(doc);
  const program = layout.metrics?.get(find(doc, 'rate').id);
  const rows = scenes(2, 1).map((r, i) => ({
    ...r,
    actionName: i === 2 ? 'Phase Same color title.' : 'Fixed Pitch.',
  }));
  const counts = collectInstanceCounts(layout, rows, {
    team1Name: '',
    team2Name: '',
  });
  expect(
    liveCountColor(program, new Map(counts.map((c) => [c.buttonId, c.count]))),
  ).toMatchObject({ display: '50%', fill: 'rgb(204, 0, 0)' });
});
