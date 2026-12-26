import { projectLinkedLabels } from './linkedLabelWindow';
import { it, expect } from 'vitest';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from '../gateways/codeWindowRuntimeFileGateway';
import { resolveRecordingLayout } from './nativeRecordingEdges';

function code(id: string, scriptSource?: string): CodeWindowButton {
  return {
    id,
    scriptIdentifier: id,
    type: 'action',
    name: id,
    x: 8,
    y: 8,
    width: 100,
    height: 32,
    scriptSource,
  };
}
function reopen(...buttons: CodeWindowButton[]): CodeWindowLayout {
  const file: unknown = JSON.parse(
    JSON.stringify(
      createCodeWindowFilePayload({
        id: 'work',
        name: 'Work',
        canvasWidth: 600,
        canvasHeight: 400,
        buttons,
      }),
    ),
  );
  if (!isCodeWindowFilePayload(file)) throw Error('Failed to reopen');
  return file.layout;
}

const follow =
  'IF (BUTTON #"start" STATE=1, PUSH BUTTON DOWN)\nIF (BUTTON #"finish" STATE=1, PUSH BUTTON UP)';
const write =
  '$v="Left"\nIF (BUTTON #"writer" STATE=1 AND BUTTON #"follow" STATE=1, ADD LABEL "Wing":$v WITH ID "side")';
it('binds local guards, tracked labels and opposite controls from unchanged v3 sources', () => {
  const file = reopen(
    { ...code('start'), hotkey: 'k' },
    code('follow', follow),
    code('writer', write),
    code('finish'),
  );
  const copy = JSON.stringify(file);
  const view = resolveRecordingLayout(file);
  expect([...view.unavailable]).toEqual([]);
  expect(view.recordingRoutes?.get('start')).toMatchObject({
    effect: 'activate',
    targetId: 'follow',
  });
  expect(view.recordingRoutes?.get('finish')).toMatchObject({
    effect: 'deactivate',
    targetId: 'follow',
  });
  expect(view.statuses.get('writer')).toMatchObject({
    effects: {
      activationRules: [
        {
          label: { group: 'Wing', name: 'Left', trackingId: 'side' },
          requires: [{ buttonId: 'follow', recording: true }],
        },
      ],
    },
  });
  expect(JSON.stringify(file)).toBe(copy);
});

it('resolves own name, code ID, immutable output and group-free label without an archive', () => {
  const file = reopen(
    code(
      'owner',
      [
        '$v=$THIS_BUTTON + "/" + $BUTTON_ID + "/" + BUTTON NAME "other" + "/" + CODE ID "Source" + "/" + @"display"',
        'IF (BUTTON #"owner" STATE=1, ADD LABEL $v WITH ID "once")',
      ].join('\n'),
    ),
    { ...code('other'), name: 'Source' },
    code('display', 'SHOW "On"'),
  );
  expect(resolveRecordingLayout(file).statuses.get('owner')).toMatchObject({
    effects: {
      activationRules: [
        { label: { name: 'owner/owner/Source/other/On', group: '' } },
      ],
    },
  });
});

it.each(['DOWN', 'UP'])(
  'compiles the local %s timer as a press route only',
  (direction) => {
    const doc = reopen(
      code('start'),
      code(
        'receiver',
        'IF (BUTTON #"start" STATE=1, PUSH BUTTON ' +
          direction +
          ' WITH DELAY 2)',
      ),
    );
    expect(
      resolveRecordingLayout(doc).recordingRoutes?.get('start'),
    ).toMatchObject({
      effect: 'sequence',
      steps: [{ seconds: 2, targetId: 'receiver', down: direction === 'DOWN' }],
    });
    doc.buttonLinks = [
      {
        id: 'edge',
        type: 'exclusive',
        fromButtonId: 'start',
        toButtonId: 'receiver',
      },
    ];
    expect(resolveRecordingLayout(doc).recordingRoutes).toBeUndefined();
    expect(resolveRecordingLayout(doc).unavailable.has('receiver')).toBe(true);
  },
);

it('allows a local PUSH to a grouped label and rejects cycles, mixed copies and ambiguous IDs', () => {
  const trigger = code('start');
  const target = {
    ...code('zone', follow.split('\n')[0]),
    type: 'label' as const,
    labelValue: 'Left',
  };
  expect(
    resolveRecordingLayout(reopen(trigger, target)).recordingRoutes?.get(
      'start',
    ),
  ).toMatchObject({
    effect: 'activate-label',
    targetId: 'zone',
  });
  for (const broken of [
    [trigger, target, { ...code('other'), scriptIdentifier: 'start' }],
    [
      {
        ...trigger,
        scriptSource: 'IF (BUTTON #"zone" STATE=1, PUSH BUTTON DOWN)',
      },
      code('zone', target.scriptSource),
    ],
    [trigger, { ...target, scriptSource: target.scriptSource + '\nUNKNOWN' }],
    [trigger, { ...target, labelTargetMode: 'linked' as const }],
  ])
    expect(
      resolveRecordingLayout(reopen(...broken)).recordingRoutes,
    ).toBeUndefined();
  const mixed = reopen(trigger, target);
  mixed.buttons.push({ ...code('inert'), type: 'native' });
  expect(resolveRecordingLayout(mixed).recordingRoutes).toBeUndefined();
});

it('renders local opacity and layer changes but does not grant invisible input', () => {
  const doc = reopen(
    code('start'),
    code('shade', 'BUTTON OPACITY 35'),
    code('hide', 'BUTTON OPACITY 0'),
    code(
      'layer',
      'IF (BUTTON #"start" STATE=1, MOVE BUTTON FRONT, MOVE BUTTON BACK)\nTEXT COLOR (100,0,0)',
    ),
  );
  const idle = resolveRecordingLayout(doc);
  expect(idle.statuses.get('shade')).toMatchObject({
    effects: { presentation: { opacity: 0.35 } },
  });
  expect(idle.unavailable.has('hide')).toBe(true);
  expect(idle.statuses.get('layer')).toMatchObject({
    effects: { presentation: { layer: 'back', titleColor: 'rgb(255, 0, 0)' } },
  });
  expect(
    resolveRecordingLayout(doc, ['start']).statuses.get('layer'),
  ).toMatchObject({ effects: { presentation: { layer: 'front' } } });
});

it('refuses malformed local label values and unusable recording durations before publishing a route', () => {
  const source = code('start');
  const label = {
    ...code('mark', follow.split('\n')[0]),
    type: 'label' as const,
    labelValue: 'Right',
  };
  for (const buttons of [
    [{ ...source, recordingMode: 'single-click' as const }, label],
    [{ ...source, leadTimeSeconds: -1 }, label],
    [source, Object.assign({ ...label }, { labelValue: 2 })],
  ]) {
    const view = resolveRecordingLayout({
      id: 'test',
      name: 'Test',
      canvasWidth: 100,
      canvasHeight: 100,
      buttons,
    });
    expect(view.recordingRoutes).toBeUndefined();
    expect(view.unavailable.has('mark')).toBe(true);
  }
});

it('shares only sealed local SHOW text with a second label window and never falls back to stale output', () => {
  const host = reopen(
    code('start'),
    { ...code('status', 'SHOW "Ready"'), name: 'Status' },
    code('next', 'SHOW @"status" + " now"'),
  );
  const reader = {
    ...reopen({
      ...code(
        'tag',
        'RENAME BUTTON "next" IN WINDOW "Work" + " / " + CODE "Status" IN WINDOW "Work"',
      ),
      type: 'label',
      labelValue: 'old',
    }),
    name: 'Tags',
    id: 'reader',
  };
  const view = () => projectLinkedLabels(host, reader, [])!;
  expect(view().layout?.buttons[0].labelValue).toBe('Ready now / Ready');
  host.buttons[1].scriptSource = 'SHOW "Changed"';
  expect(view().layout?.buttons[0].labelValue).toBe('Changed now / Changed');
  for (const bad of [
    'SHOW @"next"',
    'SHOW "A"\nRENAME "B"',
    'SHOW "X"\nUNKNOWN',
  ]) {
    host.buttons[1].scriptSource = bad;
    expect(view().unavailable.has('tag')).toBe(true);
  }
  host.buttons[1].scriptSource = 'SHOW "ok"';
  host.buttons.push({ ...code('another'), name: 'Status' });
  expect(view().unavailable.has('tag')).toBe(true);
});
