import { expect, it } from 'vitest';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';
import { resolveRecordingLayout } from './nativeRecordingEdges';
import { collectInstanceCounts } from './instanceCounts';

const code = (
  ref: number,
  scriptSource = 'SHOW COUNT INSTANCES',
): CodeWindowButton => ({
  id: String(ref),
  name: 'A',
  type: 'native',
  scriptSource,
  x: 0,
  y: 0,
  width: 120,
  height: 36,
  nativeOrigin: { ref, kind: 0, role: 'code' },
});
const context = { team1Name: 'Red', team2Name: 'Blue' };
const fixture: CodeWindowLayout = {
  id: 'counts',
  name: 'Test',
  canvasWidth: 300,
  canvasHeight: 200,
  buttons: [
    {
      ...code(1, 'SHOW COUNT INSTANCES WHERE ROW = ($THIS_BUTTON)'),
      name: '${Team1}',
    },
    code(2, '$n = COUNT INSTANCES WHERE ROW = "A"\nSHOW $n'),
    code(3),
    code(4),
    code(5),
    code(6, 'SHOW COUNT INSTANCES\nRENAME "Other"'),
    {
      ...code(7),
      nativeOrigin: { ref: 7, kind: 1, role: 'label', secondaryName: 'Group' },
    },
    {
      ...code(8),
      nativeOrigin: {
        ref: 8,
        kind: 0,
        role: 'code',
        sourceTiming: { lagEnabled: true },
      },
    },
    {
      ...code(9),
      nativeOrigin: undefined,
      type: 'action',
      showScriptOutput: true,
    },
  ],
  nativeDraft: {
    format: 'sportscode-edit-only-v1',
    offsetX: 0,
    offsetY: 0,
    fallbackRefs: [],
    omittedWindowFields: [],
    omittedButtonFields: [],
    omittedScriptFields: [],
    omittedLinkFields: [],
    links: [{ ref: 22, from: 4, to: 5, kind: 1, unresolved: false }],
  },
};

it('projects the saved name literally, never counts a pending interval and rebinds after timeline switches', () => {
  const before = structuredClone(fixture);
  const projection = resolveRecordingLayout(fixture, ['1']);
  expect([...projection.unavailable]).toEqual(['4', '5', '6', '7', '8']);
  const rows = ['A', 'A', 'a', 'Red', '${Team1}'].map((actionName) => ({
    actionName,
  }));
  const count = (input: typeof rows) =>
    collectInstanceCounts(projection, input, context).map(
      ({ buttonId, count }) => [buttonId, count],
    );
  expect(count(rows)).toEqual([
    ['1', 1],
    ['2', 2],
    ['3', 5],
    ['9', 5],
  ]);
  expect(count([])).toEqual([
    ['1', 0],
    ['2', 0],
    ['3', 0],
    ['9', 0],
  ]);
  expect(fixture).toEqual(before);
});
