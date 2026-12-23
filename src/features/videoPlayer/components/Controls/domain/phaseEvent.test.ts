import { expect, it } from 'vitest';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from '../gateways/codeWindowRuntimeFileGateway';
import { collectInstanceCounts, liveButtonCounts } from './instanceCounts';
import { resolveRecordingLayout } from './nativeRecordingEdges';

function fixture(): CodeWindowLayout {
  const geometry = { x: 0, y: 0, height: 35, width: 90 };
  return {
    id: 'w',
    name: 'w',
    canvasWidth: 400,
    canvasHeight: 300,
    buttons: [
      {
        ...geometry,
        id: 'a',
        type: 'action',
        name: 'Transit',
        scriptIdentifier: 'carrier',
      },
      {
        ...geometry,
        id: 'm',
        type: 'action',
        name: 'Boundary',
        recordingMode: 'single-click',
        lagTimeSeconds: 1,
      },
      {
        ...geometry,
        id: 'l',
        type: 'label',
        name: 'Kind',
        labelValue: 'Unresolved',
        labelTargetMode: 'linked',
        scriptSource: 'RENAME #"carrier"',
      },
      {
        ...geometry,
        id: 'cell',
        type: 'inactive',
        name: 'Total',
        scriptSource:
          '$both = COUNT "Area":"P" AND "Half":"Late" WHERE ROW = "Transit"\nSHOW $both',
      },
    ],
    buttonLinks: [
      { id: '1', type: 'start', fromButtonId: 'a', toButtonId: 'l' },
      { id: '2', type: 'exclusive', fromButtonId: 'm', toButtonId: 'l' },
      { id: '3', type: 'start', fromButtonId: 'a', toButtonId: 'm' },
    ],
  };
}
it('projects a stable phase name and refreshes grouped totals without activating a display cell', () => {
  const layout = fixture();
  const payload = createCodeWindowFilePayload(layout);
  expect(isCodeWindowFilePayload(JSON.parse(JSON.stringify(payload)))).toBe(
    true,
  );
  const projected = resolveRecordingLayout(layout);
  expect(projected.layout?.buttons[2].labelValue).toBe('Transit');
  expect(projected.unavailable.has('l')).toBe(false);
  expect(projected.unavailable.has('cell')).toBe(true);
  const timeline = [
    {
      actionName: 'Transit',
      labels: [
        { group: 'Area', name: 'P' },
        { group: 'Other', name: 'Late' },
      ],
    },
  ];
  const totals = () =>
    collectInstanceCounts(
      projected,
      timeline,
      { team1Name: '', team2Name: '' },
      'canvas',
    );
  expect(totals()).toMatchObject([{ count: 0, authoredEvent: true }]);
  timeline[0].labels[1].group = 'Half';
  expect(totals()).toMatchObject([{ count: 1, authoredEvent: true }]);
  expect(liveButtonCounts(totals())).toEqual([]);
  layout.buttons[0].name = 'New title';
  expect(resolveRecordingLayout(layout).layout?.buttons[2].labelValue).toBe(
    'New title',
  );
  expect(layout.buttons[2].labelValue).toBe('Unresolved');
});
it('rejects a missing restriction, unrelated reference, ambiguous owner and unknown side effects', () => {
  for (const mutate of [
    (l: CodeWindowLayout) => l.buttonLinks?.splice(1, 1),
    (l: CodeWindowLayout) => {
      l.buttons[1].scriptIdentifier = 'carrier';
    },
    (l: CodeWindowLayout) => {
      l.buttons[2].scriptSource = 'RENAME #"unrelated"';
    },
    (l: CodeWindowLayout) => {
      l.buttons[2].scriptSource += '\nUNSUPPORTED';
    },
    (l: CodeWindowLayout) => {
      l.buttons[1].lagTimeSeconds = 0;
    },
  ]) {
    const layout = fixture();
    mutate(layout);
    expect(isCodeWindowFilePayload({ version: 8, layout })).toBe(false);
  }
});
