import { expect, it } from 'vitest';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';
import { resolveRecordingLayout } from './nativeRecordingEdges';
import { collectReportMetrics } from './reportMetrics';
import { matchesCount } from './instanceCounts';

const metric =
  '$t = LENGTH INSTANCES WHERE ROW = #"x"\nSHOW ROUND ($t,2)\nSHOW INSTANCES WHERE ROW = #"x"';
function button(
  ref: number,
  name: string,
  scriptSource?: string,
): CodeWindowButton {
  return {
    id: 'button-' + ref,
    name,
    x: 0,
    y: 0,
    width: 90,
    height: 40,
    type: 'native',
    scriptIdentifier: ref === 1 ? 'x' : 'item' + ref,
    scriptSource,
    nativeOrigin:
      ref === 1
        ? { ref, role: 'code', kind: 0 }
        : {
            ref,
            kind: 777,
            role: 'unsupported',
            shortcut: {
              keys: 'k',
              unmodifiedKeys: 'k',
              keyCode: 40,
              modifierFlags: 0,
            },
          },
  };
}
function layout(): CodeWindowLayout {
  return {
    id: 'one',
    name: 'Window',
    canvasHeight: 200,
    canvasWidth: 500,
    buttons: [button(1, 'First'), button(2, 'Duration', metric)],
    nativeDraft: {
      format: 'sportscode-edit-only-v1',
      offsetX: 0,
      offsetY: 0,
      fallbackRefs: [],
      omittedWindowFields: [],
      omittedButtonFields: [],
      omittedScriptFields: [],
      omittedLinkFields: [],
      links: [],
    },
  };
}
const scene = (
  id: string,
  startTime: number,
  endTime: number,
  actionName = 'First',
) => ({
  id,
  actionName,
  startTime,
  endTime,
  memo: 'note',
  labels: [{ name: 'Result' }],
});
it('follows changes to the actual source and the referenced name through a saved layout without granting a native role', () => {
  const raw = layout();
  const before = structuredClone(raw);
  const first = resolveRecordingLayout(raw);
  expect(first.layout?.buttons[1].type).toBe('native');
  expect(first.unavailable.has('button-2')).toBe(true);
  const rows = [scene('a', 2, 3), scene('b', 4, 6), scene('c', 2, 7, 'Other')];
  const [current] = collectReportMetrics(first, rows);
  expect(current.display).toBe('3 秒');
  expect(
    rows.filter((s) => matchesCount(s, current.inputs[0])).map((s) => s.id),
  ).toEqual(['a', 'b']);
  expect(collectReportMetrics(first, [scene('a', 1, 2.5)])[0].display).toBe(
    '1.5 秒',
  );
  expect(collectReportMetrics(first, [])[0].display).toBe('0 秒');
  expect(collectReportMetrics(first, [scene('a', 7, 4)])[0].value).toBeNull();
  expect(raw).toEqual(before);
  const reopened = JSON.parse(JSON.stringify(raw)) as CodeWindowLayout;
  reopened.buttons[0].name = 'Other';
  const [changed] = collectReportMetrics(
    resolveRecordingLayout(reopened),
    rows,
  );
  expect(changed.display).toBe('5 秒');
  expect(
    rows.filter((s) => matchesCount(s, changed.inputs[0])).map((s) => s.id),
  ).toEqual(['c']);
});

it('uses the same program in a locally authored file and keeps the evidence for each term separate', () => {
  const raw = layout();
  raw.buttons.push({
    ...button(3, 'Total'),
    type: 'action',
    nativeOrigin: undefined,
    scriptSource:
      '$a = COUNT "Result" WHERE ROW = "First"\n$b = COUNT "Result" WHERE ROW = "Other"\n$t = $a + $b\nSHOW $t',
  });
  const projected = resolveRecordingLayout(raw);
  expect(projected.unavailable.has('button-3')).toBe(true);
  const rows = [scene('a', 1, 2), scene('b', 2, 7, 'Other')];
  const [, sum] = collectReportMetrics(projected, rows);
  expect(sum.display).toBe('2件');
  expect(
    sum.inputs.map((q) =>
      rows.filter((s) => matchesCount(s, q)).map((s) => s.id),
    ),
  ).toEqual([['a'], ['b']]);
});

it('does not use linked, ambiguous, dynamic or partial programs', () => {
  for (const mutate of [
    (raw: CodeWindowLayout) =>
      raw.nativeDraft?.links.push({
        ref: 7,
        from: 1,
        to: 2,
        kind: 1,
        unresolved: false,
      }),
    (raw: CodeWindowLayout) =>
      raw.buttons.push({ ...button(4, 'Second'), scriptIdentifier: 'x' }),
    (raw: CodeWindowLayout) =>
      (raw.buttons[0].scriptSource = 'RENAME "Changed"'),
    (raw: CodeWindowLayout) =>
      (raw.buttons[1].scriptSource = metric + '\nRENAME "Changed"'),
  ]) {
    const raw = layout();
    mutate(raw);
    expect(
      collectReportMetrics(resolveRecordingLayout(raw), [scene('a', 1, 2)]),
    ).toEqual([]);
  }
});
