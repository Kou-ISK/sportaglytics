import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import {
  canvasTotals,
  collectInstanceCounts,
  liveButtonCounts,
  matchesCount,
} from '../domain/instanceCounts';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from './codeWindowRuntimeFileGateway';

const input = Buffer.from(
  readFileSync(
    'electron/src/sportscodeWindow/movie-observations.synthetic.b64',
    'utf8',
  ),
  'base64',
);
const open = () => makeNativeDraft(input, 'Any title').layout;
const context = { team1Name: '', team2Name: '' };
const scenes = [
  ['Outside'],
  ['Inside', 'Outside', 'Outside'],
  ['Outside'],
  [],
].map((labels, i) => ({
  actionName: i === 2 ? 'Another row' : 'Guard Passage',
  labels: labels.map((name) => ({ name, group: 'Zone' })),
}));

it('isolates paired results across draft save/reopen without using an unknown role, state, shortcut or link', () => {
  const layout = open();
  const saved: unknown = JSON.parse(
    JSON.stringify(createCodeWindowFilePayload(layout)),
  );
  if (!isCodeWindowFilePayload(saved)) throw new Error('save');
  for (const source of [layout, saved.layout]) {
    const [title, pair, both] = source.buttons;
    expect(pair.nativeOrigin?.actionTypeRaw).toBe(1);
    for (const kind of [2, 3, 4, 77]) {
      pair.nativeOrigin!.kind = kind;
      pair.nativeOrigin!.actionTypeRaw = 0;
      const projection = resolveRecordingLayout(source);
      expect(projection.unavailable.size).toBe(10);
      expect(
        projection.layout!.buttons.every(
          (b) => b.type === 'native' && !b.hotkey,
        ),
      ).toBe(true);
      const canvas = collectInstanceCounts(projection, scenes, context, 'canvas');
      expect(canvas.map(c => [c.buttonId, c.displayOnly, c.count])).toEqual([
        [source.buttons[7].id, true, 3], [source.buttons[8].id, true, 2], [source.buttons[9].id, true, 3],
      ]);
      expect(liveButtonCounts(canvas)).toEqual([]);
      expect(collectInstanceCounts(projection, scenes, context)).toEqual([]);
      const results = collectInstanceCounts(projection, scenes, context, true);
      expect(results).toMatchObject([
        { buttonId: pair.id, count: 2 },
        { buttonId: both.id, count: 1 },
        { buttonId: source.buttons[6].id, count: 2, row: 'Advance', exclude: true },
        ...canvas,
      ]);
      expect(liveButtonCounts(results)).toEqual([]);
      expect(scenes.filter((s) => matchesCount(s, results[2]))).toEqual([
        scenes[0], scenes[2],
      ]);
      expect(scenes.filter((s) => matchesCount(s, results[1]))).toEqual([
        scenes[1],
      ]);
    }
    title.name = 'Another row';
    expect(
      collectInstanceCounts(
        resolveRecordingLayout(source),
        scenes,
        context,
        true,
      )[0],
    ).toMatchObject({
      row: 'Another row',
      count: 1,
    });
  }
});
it('rejects duplicate IDs, unknown script modes, links on either endpoint and dynamic row names', () => {
  for (const fault of [
    'duplicate',
    'linkedTitle',
    'linkedOutput',
    'regex',
    'missing',
    'dynamic',
    'unknown',
  ]) {
    const layout = open();
    const [title, pair, other] = layout.buttons;
    if (fault === 'duplicate') other.scriptIdentifier = title.scriptIdentifier;
    if (fault.startsWith('linked'))
      layout.nativeDraft!.links.push({
        ref: 7000,
        from: (fault === 'linkedTitle' ? title : pair).nativeOrigin!.ref,
        to: other.nativeOrigin!.ref,
        kind: 1,
        unresolved: false,
      });
    if (fault === 'regex') pair.nativeOrigin!.scriptRegularExpression = true;
    if (fault === 'missing') delete title.nativeOrigin!.scriptRegularExpression;
    if (fault === 'dynamic') title.scriptSource = 'RENAME "Other"';
    if (fault === 'unknown')
      layout.nativeDraft!.omittedScriptFields.push('unknown');
    const projection = resolveRecordingLayout(layout);
    expect(projection.reportOnly?.has(pair.id), fault).toBe(false);
    expect(projection.unavailable.has(pair.id)).toBe(true);
  }
});
it('makes a local movie visible on the canvas without granting any writer signal', () => {
  const raw = open();
  const [title, pair] = raw.buttons;
  const layout = {
    ...raw,
    nativeDraft: undefined,
    buttons: [
      { ...title, type: 'inactive' as const, nativeOrigin: undefined },
      { ...pair, type: 'movie' as const, nativeOrigin: undefined },
    ],
  };
  const projection = resolveRecordingLayout(layout);
  const results = collectInstanceCounts(projection, scenes, context, 'canvas');
  expect(results).toMatchObject([
    { buttonId: pair.id, count: 2, authoredMovie: true },
  ]);
  expect(liveButtonCounts(results)).toEqual([]);
  expect(
    collectInstanceCounts(projection, [], context, 'canvas')[0].count,
  ).toBe(0);
  expect(projection.unavailable.has(pair.id)).toBe(true);
});

it('requires a literal, unlinked, unassigned source for each passive total', () => {
  const draft = open();
  const target = draft.buttons[7];
  const view = () => resolveRecordingLayout(draft).reportOnly?.get(target.id);
  draft.nativeDraft!.omittedWindowFields.push('unknown');
  draft.nativeDraft!.omittedButtonFields.push('m_actionType');
  expect(view()).toMatchObject({displayOnly: true});
  for (const fault of ['mixed', 'missing', 'flag', 'linked', 'manual', 'archived', 'opaque', 'key', 'copy']) {
    const layout = structuredClone(draft);
    const surface = layout.buttons[7];
    const origin = surface.nativeOrigin!;
    if (fault === 'mixed') delete layout.buttons[0].nativeOrigin!.scriptRegularExpression;
    if (fault === 'missing') delete origin.scriptRegularExpression;
    if (fault === 'flag') origin.scriptRegularExpression = true;
    if (fault === 'linked') layout.nativeDraft!.links.push({
      ref: 7777, from: origin.ref, to: layout.buttons[2].nativeOrigin!.ref, kind: 555, unresolved: true,
    });
    if (fault === 'manual') surface.hotkey = 'Q';
    if (fault === 'archived') origin.shortcut = { keys:'g', unmodifiedKeys:'g', keyCode:5, modifierFlags:0 };
    if (fault === 'opaque') origin.shortcutReadStatus = 'unreadable';
    if (fault === 'key') layout.nativeDraft!.omittedButtonFields.push('m_hotkey');
    if (fault === 'copy') surface.copiedRecordingKey = 'C';
    expect(resolveRecordingLayout(layout).reportOnly?.has(surface.id), fault).toBe(false);
  }
});

it('counts instances with exactly N label occurrences without arming the display after reopen', () => {
  const layout = open();
  const display = layout.buttons[7];
  display.scriptSource = '$hits = count instances ("Mark" = 5) where row = "Run"\nshow $hits';
  const saved: unknown = JSON.parse(JSON.stringify(createCodeWindowFilePayload(layout)));
  if (!isCodeWindowFilePayload(saved)) throw new Error('save');
  const cases = [4, 5, 6, 5, 5, 0].map((n, i) => ({
    actionName: i === 3 ? 'Elsewhere' : 'Run',
    labels: [
      ...Array.from({ length: n }, () => ({ name: 'Mark', group: 'Pass' })),
      { name: 'Marker', group: 'Pass' },
    ],
  }));
  for (const source of [layout, saved.layout]) {
    const projection = resolveRecordingLayout(source);
    expect(projection.unavailable.has(display.id)).toBe(true);
    for (const mode of ['canvas', true] as const) {
      const results = collectInstanceCounts(projection, cases, context, mode)
        .filter(row => row.buttonId === display.id);
      expect(results).toMatchObject([{ count: 2, displayOnly: true, reportOnly: true }]);
      expect(cases.map(scene => matchesCount(scene, results[0])))
        .toEqual([false, true, false, false, true, false]);
      expect(liveButtonCounts(results)).toEqual([]);
    }
  }
  display.hotkey = 'Q';
  expect(resolveRecordingLayout(layout).reportOnly?.has(display.id)).toBe(false);
});

it('preserves the required second label when the same selection drives a count and a movie', () => {
  const layout = open();
  const target = layout.buttons[1];
  const selection = 'instances ("Outside" < 3 and "Inside") where row = "Guard Passage"';
  target.scriptSource = '$set = ' + selection + '\nshow count $set\nshow $set';
  const read = () => collectInstanceCounts(resolveRecordingLayout(layout), scenes, context, true)
    .find(row => row.buttonId === target.id);
  const output = read()!;
  expect(output.count).toBe(1);
  expect(scenes.filter(scene => matchesCount(scene,output))).toEqual([scenes[1]]);
  expect(liveButtonCounts([output])).toEqual([]);
  target.scriptSource = 'SHOW COUNT ' + selection + '\nSHOW ' + selection.replace('< 3','< 2');
  expect(read()).toBeUndefined();
  target.scriptSource = 'SHOW COUNT ' + selection + '\nSHOW ' + selection;
  target.nativeOrigin!.scriptRegularExpression = true;
  expect(read()).toBeUndefined();
});

it('separates label occurrences from matching scenes after reopening an inactive or archival display', () => {
  const layout = open();
  const [labels, named, group] = layout.buttons.slice(7);
  labels.scriptSource = '$values = LABELS IN INSTANCES WHERE ROW = "Guard Passage"\nSHOW COUNT $values';
  named.scriptSource = 'SHOW COUNT LABEL "Outside" IN INSTANCES LIMIT 1,1';
  group.scriptSource = 'SHOW COUNT INSTANCES WHERE GROUP = "Zone"';
  const saved: unknown = JSON.parse(JSON.stringify(createCodeWindowFilePayload(layout)));
  if (!isCodeWindowFilePayload(saved)) throw new Error('save');
  const local = {
    ...layout, nativeDraft: undefined,
    buttons: [labels, named, group].map(button => ({
      ...button, type: 'inactive' as const, nativeOrigin: undefined,
    })),
  };
  const timed = scenes.map((scene, startTime) => ({ ...scene, startTime })).reverse();
  for (const document of [layout, saved.layout, local]) {
    const projection = resolveRecordingLayout(document);
    const read = (rows: typeof timed) => collectInstanceCounts(projection, rows, context, 'canvas');
    const results = read(timed);
    expect(canvasTotals(results)).toEqual([
      { buttonId: labels.id, count: 4 },
      { buttonId: named.id, count: 2 },
      { buttonId: group.id, count: 3 },
    ]);
    expect(results.map(row => row.count)).toEqual([2, 1, 3]);
    expect(liveButtonCounts(results)).toEqual([]);
    expect(canvasTotals(read([])).map(row => row.count)).toEqual([0, 0, 0]);
    const tied = read(timed.map(scene => ({ ...scene, startTime: 1 })));
    expect(tied[1].issue).toBeTruthy();
    expect(canvasTotals(tied).map(row => row.buttonId)).toEqual([labels.id, group.id]);
    expect(liveButtonCounts(tied)).toEqual([]);
  }
  labels.scriptSource += '\nPUSH BUTTON DOWN';
  named.nativeOrigin!.scriptRegularExpression = true;
  group.hotkey = 'Z';
  expect(collectInstanceCounts(resolveRecordingLayout(layout), timed, context, 'canvas')).toEqual([]);
});

it('matches period and phase inside one instance for a passive display and a paired movie', () => {
  const layout = open();
  const display = layout.buttons[7];
  const movie = layout.buttons[1];
  const expr = '"Period":"Second" AND "Attack" WHERE ROW = "Entry"';
  display.scriptSource = '$hits = COUNT ' + expr + '\nSHOW $hits';
  movie.scriptSource = '$set = ' + expr + '\nSHOW COUNT $set\nSHOW $set';
  const period = { group: 'Period', name: 'Second' };
  const phase = { group: 'Phase', name: 'Attack' };
  const other = { group: 'Period', name: 'First' };
  const rows = [
    [period, phase, phase],
    [other, phase, { group: 'Order', name: 'Second' }],
    [period],
    [phase],
    [period, phase],
  ].map((labels, i) => ({ actionName: i === 4 ? 'Exit' : 'Entry', labels }));
  const saved: unknown = JSON.parse(JSON.stringify(createCodeWindowFilePayload(layout)));
  if (!isCodeWindowFilePayload(saved)) throw Error('save');
  for (const file of [layout, saved.layout]) {
    const model = resolveRecordingLayout(file);
    const reports = collectInstanceCounts(model, rows, context, true)
      .filter(r => r.buttonId === display.id || r.buttonId === movie.id);
    expect(reports).toMatchObject([
      { buttonId: movie.id, count: 1 },
      { buttonId: display.id, count: 1, displayOnly: true },
    ]);
    for (const result of reports) {
      expect(rows.filter(scene => matchesCount(scene, result))).toEqual([rows[0]]);
    }
    expect(model.unavailable.has(display.id)).toBe(true);
    expect(liveButtonCounts(reports)).toEqual([]);
  }
  for (const invalid of [
    'SHOW COUNT ' + expr + '\nSHOW ' + expr.replace('Second', 'First'),
    '$set = ' + expr + ' OR "Pass"\nSHOW COUNT $set\nSHOW $set',
    '$set = ' + expr + '\nSHOW COUNT $set\nSHOW $other',
  ]) {
    movie.scriptSource = invalid;
    expect(resolveRecordingLayout(layout).reportOnly?.has(movie.id)).toBe(false);
  }
});

it('keeps unverified pairs report-only when both label groups are qualified', () => {
  const layout = open();
  const display = layout.buttons[7];
  const movie = layout.buttons[1];
  const expr = '"Period":"Second" AND "Phase":"Attack" WHERE ROW = "Entry"';
  display.scriptSource = 'SHOW COUNT ' + expr;
  const period = { group: 'Period', name: 'Second' };
  const phase = { group: 'Phase', name: 'Attack' };
  const rows = [[period, phase], [period], [phase], [period, {...phase,group:'Other'}]]
    .map((labels, i) => ({ id: String(i), actionName:'Entry', labels }));
  for (const script of [
    '$set = ' + expr + '\nSHOW COUNT $set\nSHOW $set',
    '$hits = COUNT ' + expr + '\nSHOW $hits\nSHOW ' + expr,
    'SHOW COUNT ' + expr + '\nSHOW ' + expr,
  ]) {
    movie.scriptSource = script;
    const saved: unknown = JSON.parse(JSON.stringify(createCodeWindowFilePayload(layout)));
    if (!isCodeWindowFilePayload(saved)) throw Error('save');
    for (const doc of [layout, saved.layout]) {
      const model = resolveRecordingLayout(doc);
      const results = collectInstanceCounts(model, rows, context, true)
        .filter(r => r.buttonId === display.id || r.buttonId === movie.id);
      expect(results).toMatchObject([
        {buttonId:movie.id, count:1, reportOnly:true},
        {buttonId:display.id, count:1, displayOnly:true},
      ]);
      expect(results[0].archivePreview).toBeUndefined();
      expect(model.clipPreviews?.has(movie.id) ?? false).toBe(false);
      for (const result of results)
        expect(rows.filter(row => matchesCount(row,result))).toEqual([rows[0]]);
      expect(liveButtonCounts(results)).toEqual([]);
    }
  }
  movie.scriptSource = 'SHOW COUNT ' + expr + '\nSHOW ' + expr.replace('Second', 'First');
  expect(resolveRecordingLayout(layout).reportOnly?.has(movie.id)).toBe(false);
});
