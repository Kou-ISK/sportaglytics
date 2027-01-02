import { expect, it } from 'vitest';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';
import { resolveRecordingLayout } from './nativeRecordingEdges';
import { percentagePreviews } from './reportMetrics';

function passive(
  name: string,
  id: string,
  scriptSource?: string,
  color?: string,
): CodeWindowButton {
  return {
    name,
    scriptIdentifier: id,
    id: 'btn-' + id,
    type: 'inactive',
    scriptSource,
    color,
    x: 0,
    y: 0,
    width: 32,
    height: 24,
  };
}
const ratio = (part: string) => `$x=Length instances where row = #'first'
$y=Length instances where row = #"second"
$sum=$x+$y
$ratio=$${part}/$sum
$whole=ROUND ($ratio*100,0)
Show $whole`;
const bar = `$n=NUMBER ($this_button)
$bound=$n +1
$first=@"first"
$second=@"second"
IF($bound <= $first, BUTTON COLOR #"lit", BUTTON COLOR #"rest")`;
function layout(): CodeWindowLayout {
  return {
    id: 'canvas',
    name: 'Display',
    canvasWidth: 500,
    canvasHeight: 300,
    buttons: [
      passive('North', 'first', ratio('x')),
      passive('South', 'second', ratio('y')),
      passive('A', 'lit', undefined, '#880000'),
      passive('B', 'rest', undefined, '#000088'),
      ...Array.from({ length: 50 }, (_, i) =>
        passive(String(2 * i + 1), 'p' + i, bar),
      ),
    ],
  };
}
const row = (actionName: string, endTime: number) => ({
  id: actionName,
  actionName,
  startTime: 0,
  endTime,
  memo: '',
  labels: [],
});
it('reads two duration outputs and updates all passive color thresholds without recording', () => {
  const doc = layout();
  const projected = resolveRecordingLayout(JSON.parse(JSON.stringify(doc)));
  const collect = (a: number, b: number) =>
    percentagePreviews(projected, [row('North', a), row('South', b)]);
  expect(collect(57,143)[0].durationOutput).toBe('29%');
  const result = collect(6, 4);
  expect(result.slice(0, 2).map((p) => p.durationOutput)).toEqual([
    '60%',
    '40%',
  ]);
  expect(result.filter((p) => p.outputColor === '#880000')).toHaveLength(30);
  expect(result.filter((p) => p.outputColor === '#000088')).toHaveLength(20);
  expect(collect(0, 5).filter((p) => p.outputColor === '#880000')).toHaveLength(
    0,
  );
  expect(collect(0, 0).filter((p) => p.outputColor)).toHaveLength(0);
  expect(doc.buttons.every((b) => projected.unavailable.has(b.id))).toBe(true);
});
it('rejects ambiguous IDs, non-numeric titles and trailing commands', () => {
  const doc = layout();
  doc.buttons[4].name = '3x';
  doc.buttons[5].scriptSource += '\nPUSH BUTTON DOWN';
  expect(resolveRecordingLayout(doc).percentage?.cells.size).toBe(48);
  doc.buttons.push(passive('dup', 'first'));
  expect(resolveRecordingLayout(doc).percentage?.cells.size).toBe(0);
});

it('avoids computing a literal duration for a team placeholder alias', () => {
  const doc = layout();
  doc.buttons[0].name = 'Team1 Region';
  expect(resolveRecordingLayout(doc).percentage?.cells.size).toBe(0);
});
