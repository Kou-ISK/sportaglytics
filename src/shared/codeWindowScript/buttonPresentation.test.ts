import { expect, it } from 'vitest';
import { readButtonEffects } from './buttonPresentation';
import { stateIndex } from './stateReferences';
import type { CodeWindowScriptInput as Input } from './resolveNames';

const saved: Input = {
  id: 'a',
  scriptIdentifier: 'origin',
  name: 'Spain',
  native: true,
  textScope: 'native',
  recording: false,
};
const art: Input = {
  id: 'b',
  name: 'Spain',
  native: true,
  decorative: true,
  skipEvaluation: true,
};
const label: Input = {
  id: 'c',
  name: 'Mark',
  native: true,
  textScope: 'native',
  stateLabel: true,
};
function read(scriptSource: string, target = label, anchors = [saved]) {
  const self = { ...target, scriptSource };
  return readButtonEffects(self, stateIndex([self, ...anchors]))?.presentation;
}

it('resolves the archived name by ID or its own title with quoted text and complementary layers', () => {
  const paired = [
    '$choice = BUTTON NAME "origin"',
    '$player_button = $this_button',
    'IF ($choice = $player_button, BUTTON OPACITY 100, BUTTON OPACITY 0)',
    'IF ($choice = $player_button, MOVE BUTTON FRONT, MOVE BUTTON BACK)',
  ].join('\n');
  expect(read(paired, art)).toEqual({ opacity: 1, layer: 'front' });
  expect(read(paired, { ...art, name: 'Other' })).toEqual({
    opacity: 0,
    layer: 'back',
  });
  expect(read(paired, label)).toBeUndefined();
  expect(
    read('$team = #"origin"\nIF ( $team = "Spain", MOVE BUTTON FRONT)'),
  ).toEqual({ layer: 'front' });
  expect(
    read('$team = #"origin"\nIF ( $team != "Germany", MOVE BUTTON BACK)'),
  ).toEqual({ layer: 'back' });
  expect(
    read(
      '$t=BUTTON NAME "origin"\nIF($t = "A,B (1)", MOVE BUTTON FRONT, MOVE BUTTON BACK)',
      label,
      [{ ...saved, name: 'A,B (1)' }],
    ),
  ).toEqual({ layer: 'front' });
});

it('evaluates only a finite set of visual writes with numeric state, separate fill/title/output and early exit', () => {
  const script = [
    '$flag=button #"origin" state',
    'IF ($flag < 1, EXIT)',
    'SHOW "A, B"',
    'BUTTON COLOR (100,0,0,20)',
    'TEXT COLOR (100,0,0,40)',
    'OUTPUT COLOR (0,25,75)',
  ].join('\n');
  expect(read(script)).toEqual({});
  expect(read(script, label, [{ ...saved, recording: true }])).toEqual({
    output: 'A, B',
    color: 'rgba(255, 0, 0, 0.2)',
    titleColor: 'rgba(255, 0, 0, 0.4)',
    outputColor: 'rgb(0, 64, 191)',
  });
  const conditional =
    'IF (button #"origin" state = 1, MOVE BUTTON FRONT, MOVE BUTTON BACK)';
  expect(read(conditional)).toEqual({ layer: 'back' });
  expect(read(conditional, label, [{ ...saved, recording: true }])).toEqual({
    layer: 'front',
  });
  const named =
    'IF (button "Spain" state = 1, MOVE BUTTON FRONT, MOVE BUTTON BACK)';
  expect(read(named)).toEqual({ layer: 'back' });
  expect(
    read(named, label, [
      saved,
      { ...saved, id: 'other', scriptIdentifier: 'extra' },
    ]),
  ).toBeUndefined();
});

it('refuses ambiguous or ineligible sources even in a false arm', () => {
  const script = '$pick=#"origin"\nIF ($pick = "Other", MOVE BUTTON FRONT)';
  expect(read(script)).toEqual({});
  for (const refs of [
    [],
    [saved, { ...saved, id: 'other' }],
    [{ ...saved, textScope: undefined }],
    [{ ...saved, scriptSource: 'RENAME "new"' }],
    [{ ...saved, skipEvaluation: true }],
    [{ ...saved, textScope: 'local' as const }],
  ]) {
    expect(read(script, label, refs)).toBeUndefined();
  }
});
it.each([
  'MOVE BUTTON FRONT\nMOVE BUTTON BACK',
  'MOVE BUTTON FRONT\nRENAME "unrelated"',
  'TEXT COLOR (100,0,101)',
  'TEXT COLOR (1,2,3)',
  'TEXT COLOR (1,1,1,101)',
  'OUTPUT COLOR (100,0,0)',
  'BUTTON OPACITY 0',
  'IF (button #"origin" state = 0, EXIT)\nTEXT COLOR (0,0,0)\nOPEN "external"',
  'IF (button #"origin" state = 1, MOVE BUTTON FRONT, TEXT COLOR (100,0,0))',
  'IF (button #"origin" state = 1, MOVE BUTTON FRONT, )',
  '$a=#"origin"\n$A="new"\nIF ($a = $A, MOVE BUTTON FRONT)',
  '$a=#"missing"\nMOVE BUTTON FRONT',
  'MOVE BUTTON BACK\nSHOW $bad',
  'EXIT\nMOVE BUTTON BACK',
  'MOVE BUTTON FRONT\nIF (button #"origin" state = 1, EXIT)',
  'TEXT COLOR (100,0,0)\n' + ' '.repeat(16400),
])(
  'rejects a partial presentation or unsafe recording projection %s',
  (source) => {
    expect(read(source)).toBeUndefined();
  },
);

it('reads the authored identifier only, never a generated object ID or rendered caption', () => {
  const self = { ...label, scriptIdentifier: 'case42' };
  const command = 'show "my button id is " + $BUTTON_ID';
  expect(read(command, self)).toEqual({ output: 'my button id is case42' });
  expect(read('$x=$BUTTON_ID\nSHOW $x', self)).toEqual({ output: 'case42' });
  expect(read(command, label)).toBeUndefined();
  expect(
    read(command, self, [{ ...saved, scriptIdentifier: 'case42' }]),
  ).toBeUndefined();
  expect(
    read('$button_id="override"\nSHOW $button_id\nMOVE BUTTON FRONT', self),
  ).toBeUndefined();
  expect(read('SHOW "literal" + $unknown', self)).toBeUndefined();
});

const compound = [
  '$running = BUTTON #"origin" STATE',
  'IF ($running=1, RENAME "North")',
  'IF ($running=1, RENAME GROUP "Side")',
  'IF ($running=1, MOVE BUTTON FRONT, MOVE BUTTON BACK)',
].join('\n');

it.each([
  compound.replace('North', ' '),
  compound.replace('North', ''),
  compound.replace('"North"', '$THIS_BUTTON'),
  compound.replace('North"', 'North", RENAME GROUP "Other"'),
  compound.replace(
    '$running=1, RENAME',
    '$running=1 OR BUTTON #"missing" STATE=0, RENAME',
  ),
  compound.replace(
    '$running=1, RENAME',
    '$running=1 OR BUTTON "Spain" STATE=0, RENAME',
  ),
  compound.replace(
    '$running=1, RENAME',
    '$running=1 OR $running=0 AND $running=1, RENAME',
  ),
  compound.replace('"Side"', '"Side" +'),
  compound.replace('"Side"', '"Side" + $running'),
  compound + '\nIF ($running=1, EXIT)\nSHOW "x"',
  compound + '\nIF ($running=1, RENAME GROUP "Extra")',
  compound + '\nADD LABEL "x":$running WITH ID "test"',
  compound + '\nSHOW @"unverified"',
  compound + '\nIF ($running=0, PUSH BUTTON UP)',
  compound + '\nUNKNOWN',
])(
  'fails the entire compound write on an invalid arm or mixed operation %s',
  (scriptSource) => {
    for (const recording of [false, true]) {
      expect(
        read(scriptSource, { ...label, nativeLabelValueAnchor: true }, [
          { ...saved, recording },
        ]),
      ).toBeUndefined();
    }
  },
);

it('does not grant label writes to a Code, image, or unconfirmed label role', () => {
  for (const candidate of [
    art,
    label,
    { ...saved, id: 'code', scriptIdentifier: 'code' },
  ])
    expect(read(compound, candidate)).toBeUndefined();
});

it('binds complementary SHOW and OUTPUT COLOR by resolved identity without ordering concurrent writes', () => {
  const program = [
    '$a=BUTTON #"origin" STATE',
    'IF ($a=1, SHOW "DOWN")',
    'IF (BUTTON "Spain" STATE=0, SHOW "UP")',
    'IF ($a=0, OUTPUT COLOR (100,0,0))',
    'IF ($a=1, OUTPUT COLOR (0,0,100))',
  ].join('\n');
  expect(read(program)).toEqual({
    output: 'UP',
    outputColor: 'rgb(255, 0, 0)',
  });
  expect(read(program, label, [{ ...saved, recording: true }])).toEqual({
    output: 'DOWN',
    outputColor: 'rgb(0, 0, 255)',
  });
  for (const invalid of [
    program.replace('STATE=0', 'STATE=1'),
    program.replace('"UP"', '@"missing"'),
    program + '\nIF ($a=0, SHOW "again")',
    program.replace('SHOW "UP"', 'SHOW "UP", SHOW "other"'),
    program.replace('OUTPUT COLOR (0,0,100)', 'OUTPUT COLOR (0,0,101)'),
  ])
    expect(read(invalid)).toBeUndefined();
});

it('preserves legacy single-source output pairs without opening partial multi-source writes', () => {
  const local: Input = { ...label, native: false, textScope: 'local' };
  const a: Input = {
    ...saved,
    native: false,
    textScope: 'local',
    recording: true,
  };
  const b: Input = {
    ...a,
    id: 'b',
    name: 'Away',
    scriptIdentifier: 'peer',
    recording: false,
  };
  const program = [
    'IF (BUTTON #"origin" STATE=1 AND BUTTON #"peer" STATE=1, SHOW "both")',
    'IF (BUTTON #"origin" STATE=0, SHOW "off")',
    'IF (BUTTON #"origin" STATE=1, RENAME "new")',
  ];
  for (const order of [program, [program[1], program[0], program[2]]]) {
    const script = order.join('\n');
    expect(read(script, local, [a, b])).toBeUndefined();
    expect(
      read(script.replace(' AND BUTTON #"peer" STATE=1', ''), local, [a, b]),
    ).toEqual({ output: 'both' });
    const self = {
      ...label,
      nativeLabelValueAnchor: true,
      scriptSource: script,
    };
    const refs = [
      self,
      { ...saved, recording: true },
      { ...saved, id: 'b', name: 'Away', scriptIdentifier: 'peer' },
    ];
    expect(
      readButtonEffects(self, stateIndex(refs))?.inactiveState?.writesValue,
    ).toBe(true);
  }
});

it.each(['RENAME', 'RENAME GROUP'])(
  'waits for the only SHOW before writing a partitioned %s',
  (write) => {
    const self = {
      ...label,
      nativeLabelValueAnchor: true,
      scriptSource: [
        'IF (BUTTON #"origin" STATE=1, ' + write + ' "On")',
        'IF (BUTTON #"origin" STATE=0, ' + write + ' "Off")',
        'IF (BUTTON #"origin" STATE=1, SHOW "On")',
        'MOVE BUTTON FRONT',
      ].join('\n'),
    };
    const apply = (recording: boolean) =>
      readButtonEffects(self, stateIndex([self, { ...saved, recording }]));
    expect(apply(false)?.inactiveState).toEqual({
      writesValue: write === 'RENAME',
      writesGroup: write !== 'RENAME',
    });
    expect(apply(true)).toMatchObject({
      [write === 'RENAME' ? 'rename' : 'renameGroup']: 'On',
      presentation: { output: 'On' },
    });
  },
);

it('requires literal-script approval even for a passive image with a single coloured output', () => {
  const script = 'SHOW "Tracking"\nOUTPUT COLOR (0,0,100)';
  expect(read(script, art)).toBeUndefined();
  expect(read(script, { ...art, paintOnly: true })).toEqual({
    output: 'Tracking',
    outputColor: 'rgb(0, 0, 255)',
  });
});
