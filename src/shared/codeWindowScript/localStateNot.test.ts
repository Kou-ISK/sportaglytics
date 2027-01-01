import { describe, expect, it } from 'vitest';
import { bindActivationLabels } from './activationLabel';
import { readPushProgram } from './pushProgram';
import {
  resolveCodeWindowNames,
  type CodeWindowScriptInput,
} from './resolveNames';
import { readStateTerm } from './stateReferences';
import { compileCodeWindowTextProgram } from './textProgram';
import { windowGuard } from './windowCondition';

const aliases = new Map([['flag', { by: 'id' as const, key: 'A' }]]);
const declarations = new Map([['flag', { window: 'Window', key: 'A' }]]);
const read = (source: string) =>
  readStateTerm(source + ', SHOW "x"', aliases, undefined, true);
const guard = (source: string) =>
  windowGuard('IF (' + source + ', SHOW "x")', declarations, true);

describe('explicit local unary NOT', () => {
  it.each([
    ['=1', false],
    ['=0', true],
    ['!=1', true],
    ['!=0', false],
    ['>0', false],
    ['<1', true],
  ] as const)(
    'inverts only a validated %s predicate',
    (comparison, recording) => {
      for (const subject of ['BUTTON #"A" STATE', '$flag']) {
        const condition = 'nOt (' + subject + ' ' + comparison + ')';
        expect(
          readStateTerm(condition + ', SHOW "x"', aliases),
        ).toBeUndefined();
        expect(read(condition)?.term).toEqual({
          by: 'id',
          key: 'A',
          recording,
        });
      }
      for (const subject of ['BUTTON "A" STATE IN WINDOW "Window"', '$flag']) {
        const condition = 'NOT(' + subject + comparison + ')';
        expect(
          windowGuard('IF(' + condition + ', SHOW "x")', declarations),
        ).toBeUndefined();
        expect(guard(condition)?.condition.terms).toMatchObject([
          { key: 'A', window: 'Window', expected: recording ? '1' : '0' },
        ]);
      }
    },
  );

  it('retains namespaces and does not rewrite quoted names or the body', () => {
    const condition =
      'NOT (button "NOT (A)" state in window "W)" = 1) OR $flag = 1';
    expect(guard(condition)).toMatchObject({
      condition: {
        operator: 'or',
        terms: [
          { key: 'NOT (A)', window: 'W)', expected: '0' },
          { key: 'A', window: 'Window', expected: '1' },
        ],
      },
      body: 'SHOW "x"',
    });
    expect(read('NOT (button "A" state = 0)')?.term).toEqual({
      by: 'name',
      key: 'A',
      recording: true,
    });
    expect(
      guard('NOT ($flag=1) AND BUTTON "A" STATE IN WINDOW "Window"=1'),
    ).toBeUndefined();
    expect(
      guard(
        'NOT ($flag=1) AND BUTTON "B" STATE IN WINDOW "W"=0 OR BUTTON "C" STATE IN WINDOW "W"=0',
      ),
    ).toBeUndefined();
  });

  it.each([
    'NOT $flag = 1',
    'NOT ($flag = 1',
    'NOT ($flag = 1))',
    'NOT (NOT ($flag=1))',
    'NOT (($flag=1))',
    'NOT ($missing=0)',
    'NOT ($flag = 0 OR $flag = 1)',
    'NOT ($flag = 1, SHOW "ignored")',
    'NOT ($flag > 1)',
    'NOT ($flag < 0)',
    'NOT ($flag = 2)',
    'NOT ($flag = 0.0)',
    'NOT ($flag = "1")',
    'NOT ($flag = 1) extra',
  ])('rejects %s in both readers', (source) => {
    expect(read(source)).toBeUndefined();
    expect(guard(source)).toBeUndefined();
  });
});

const code = (id: string, recording: boolean): CodeWindowScriptInput => ({
  id,
  name: 'Same',
  scriptIdentifier: id,
  textScope: 'local',
  native: false,
  recording,
});
const target: CodeWindowScriptInput = {
  id: 'target',
  name: 'Label',
  stateLabel: true,
  native: false,
  textScope: 'local',
};
const resolve = (
  scriptSource: string,
  sources: CodeWindowScriptInput[],
  receiver = target,
) =>
  resolveCodeWindowNames([...sources, { ...receiver, scriptSource }]).get(
    target.id,
  );
const label = 'IF (NOT (BUTTON #"B" STATE = 1), RENAME "Off")';

it('selects a local label by ID and immutable alias under homogeneous AND and OR', () => {
  const source = [
    '$flag = BUTTON #"B" STATE',
    'IF (BUTTON #"A" STATE = 1 AND NOT ($flag = 1), RENAME "One")',
    'IF (NOT (BUTTON #"A" STATE = 1) OR NOT ($flag = 0), RENAME "Other")',
  ].join('\n');
  for (const a of [true, false]) {
    for (const b of [true, false]) {
      expect(resolve(source, [code('A', a), code('B', b)])).toMatchObject({
        status: 'resolved',
        effects: { rename: a && !b ? 'One' : 'Other', stateDependent: true },
      });
    }
  }
});

it('rejects incomplete, colliding or ineligible inputs even when an OR is already true', () => {
  const source =
    'IF (BUTTON #"A" STATE = 1 OR NOT (BUTTON #"B" STATE = 1), RENAME "Bad")';
  const b = code('B', false);
  for (const inputs of [
    [],
    [b, { ...b, id: 'duplicate', skipEvaluation: true }],
    [{ ...b, native: true, textScope: 'native' as const }],
    [{ ...b, recording: undefined }],
    [{ ...b, skipEvaluation: true }],
    [{ ...b, textScope: undefined }],
  ])
    expect(resolve(source, [code('A', true), ...inputs])?.status).toBe(
      'blocked',
    );
  for (const script of [
    '$v = BUTTON #"B" STATE\n$V = BUTTON #"A" STATE\nIF (NOT ($v=1), RENAME "x")',
    'IF (NOT (BUTTON #"B" STATE=1) AND BUTTON #"B" STATE=0, RENAME "x")',
    'IF (NOT (BUTTON #"B" STATE=1) AND BUTTON #"A" STATE=1 OR BUTTON #"C" STATE=1, RENAME "x")',
    label + '\nIF (NOT (BUTTON #"A" STATE=1), RENAME "second")',
  ])
    expect(
      resolve(script, [code('A', false), b, code('C', true)])?.status,
    ).toBe('blocked');
});

it('admits native state comparisons without granting missing or unscoped states', () => {
  const native = { ...target, native: true, textScope: 'native' as const };
  expect(
    resolve(
      label,
      [{ ...code('B', false), native: true, recording: undefined }],
      native,
    )?.status,
  ).toBe('blocked');
  expect(
    resolve(label, [code('B', false)], { ...target, textScope: undefined })
      ?.status,
  ).toBe('blocked');
  expect(compileCodeWindowTextProgram(label, true).ok).toBe(false);
  expect(
    compileCodeWindowTextProgram(label, 'native', false, undefined, true, true)
      .ok,
  ).toBe(true);
  expect(
    readPushProgram('IF (NOT (BUTTON #"B" STATE=0), PUSH BUTTON DOWN)'),
  ).toBeUndefined();
  expect(
    readPushProgram('IF (NOT (BUTTON #"B" STATE=0), PUSH BUTTON DOWN)', true),
  ).toEqual(readPushProgram('IF (BUTTON #"B" STATE=1, PUSH BUTTON DOWN)'));
  expect(
    readPushProgram('IF (NOT (BUTTON #"B" STATE=1), PUSH BUTTON DOWN)', true),
  ).toBeUndefined();
  expect(
    bindActivationLabels(
      'IF (NOT (BUTTON #"B" STATE=0), ADD LABEL "G":"x" WITH ID "x")',
      'B',
      new Map(),
      new Map(),
    )?.ok,
  ).not.toBe(true);
});

it('uses one local snapshot for a two-way status display and its independently selected colour', () => {
  const script = [
    '$active = BUTTON #"A" STATE',
    'IF (NOT ($active=1), SHOW "Waiting", SHOW "Tracked")',
    'IF ($active=1, OUTPUT COLOR(0,100,0), OUTPUT COLOR(100,0,0))',
  ].join('\n');
  for (const active of [false, true, false]) {
    expect(resolve(script, [code('A', active)])).toMatchObject({
      status: 'resolved',
      effects: {
        presentation: {
          output: active ? 'Tracked' : 'Waiting',
          outputColor: active ? 'rgb(0, 255, 0)' : 'rgb(255, 0, 0)',
        },
      },
    });
  }
  expect(resolve(script, [])?.status).toBe('blocked');
});

it('uses the same scoped state vocabulary for direct, aliased and negated label programs', () => {
  for (const a of [true, false])
    for (const b of [true, false]) {
      for (const comparison of [
        '$held=0',
        'NOT ($held=1)',
        'BUTTON #"B" STATE!=1',
      ]) {
        const predicate = 'BUTTON #"A" STATE=1 AND ' + comparison;
        const script = [
          ...(comparison.includes('$') ? ['$held=BUTTON #"B" STATE'] : []),
          'IF (' + predicate + ', RENAME "Fast", RENAME "Set")',
          'IF (' + predicate + ', RENAME GROUP "Wide", RENAME GROUP "Narrow")',
        ].join('\n');
        expect(resolve(script, [code('A', a), code('B', b)])).toMatchObject({
          status: 'resolved',
          effects: {
            rename: a && !b ? 'Fast' : 'Set',
            renameGroup: a && !b ? 'Wide' : 'Narrow',
          },
        });
        for (const invalid of [
          { native: true },
          { textScope: undefined },
          { skipEvaluation: true },
          { recording: undefined },
        ])
          expect(
            resolve(script, [code('A', a), { ...code('B', b), ...invalid }])
              ?.status,
          ).toBe('blocked');
      }
    }
});

it('applies an early stop to both the local label and its status, and validates all dormant branches', () => {
  const program = [
    '$ready=BUTTON #"A" STATE',
    '$held=BUTTON #"B" STATE',
    'IF ($ready=0, EXIT)',
    'IF ($held=1, RENAME "Pair", RENAME "Solo")',
    'IF ($held=1, RENAME GROUP "Match", RENAME GROUP "Practice")',
    'IF ($held=1, SHOW "Two", SHOW "One")',
    'IF ($held=1, OUTPUT COLOR (0,100,0), OUTPUT COLOR (100,0,0))',
  ].join('\n');
  for (const b of [false, true]) {
    expect(resolve(program, [code('A', false), code('B', b)])).toMatchObject({
      status: 'resolved',
      effects: {
        rename: '',
        inactiveState: { writesGroup: true, writesValue: true },
      },
    });
    for (const text of [
      program,
      program
        .replace('IF ($ready=0, EXIT)', '')
        .replace('$ready=BUTTON #"A" STATE', ''),
    ])
      expect(resolve(text, [code('A', true), code('B', b)])).toMatchObject({
        status: 'resolved',
        effects: {
          rename: b ? 'Pair' : 'Solo',
          renameGroup: b ? 'Match' : 'Practice',
          presentation: {
            output: b ? 'Two' : 'One',
            outputColor: b ? 'rgb(0, 255, 0)' : 'rgb(255, 0, 0)',
          },
        },
      });
    for (const bad of [
      program + '\nUNKNOWN',
      program.replace('100,0,0', '101,0,0'),
      program.replace('SHOW "One"', 'RENAME "One"'),
    ])
      expect(resolve(bad, [code('A', false), code('B', b)])?.status).toBe(
        'blocked',
      );
  }
});

it('inverts one native STATE comparison after binding and never negates unknown state', () => {
  const receiver = {
    ...target,
    native: true,
    textScope: 'native' as const,
    nativeLabelValueAnchor: true,
  };
  const writer = (recording?: boolean) => ({
    ...code('B', false),
    recording,
    name: 'Gate',
    native: true,
    textScope: 'native' as const,
    nativeCode: { recording },
  });
  for (const condition of [
    'NOT (BUTTON #"B" STATE = 1)',
    'NOT (BUTTON "Gate" STATE != 0)',
    'NOT (BUTTON #"B" STATE > 0)',
  ]) {
    const script = 'IF (' + condition + ', RENAME "Off", RENAME "On")';
    for (const active of [false, true]) {
      expect(resolve(script, [writer(active)], receiver)).toMatchObject({
        status: 'resolved',
        effects: { rename: active ? 'On' : 'Off' },
      });
    }
    for (const absent of [
      [],
      [writer()],
      [writer(false), { ...writer(true), id: 'second' }],
    ]) {
      expect(resolve(script, absent, receiver)?.status).toBe('blocked');
    }
  }
  for (const term of [
    'NOT BUTTON "Gate" STATE=1',
    'NOT (BUTTON "Gate" STATE=2)',
    'NOT (BUTTON "Gate" STATE=0 OR BUTTON "Gate" STATE=1)',
  ]) {
    expect(
      resolve('IF (' + term + ', RENAME "No")', [writer(false)], receiver)
        ?.status,
    ).toBe('blocked');
  }
});

it('reads both arms of a shared switch before choosing a value or status', () => {
  const choose = (yes: string, no: string) => [
    '$phase=BUTTON #"p" STATE',
    'IF ((NOT ($phase=0) AND BUTTON #"a" STATE=1) OR (BUTTON #"p" STATE=0 AND BUTTON #"b" STATE=1), ' + yes + ', ' + no + ')',
  ].join('\n');
  const rename = choose('RENAME "Yes"', 'RENAME "No"');
  const display = choose('SHOW "Yes"', 'SHOW "No"') +
    '\n' + choose('OUTPUT COLOR(0,100,0)', 'OUTPUT COLOR(100,0,0)').split('\n')[1];
  for (const p of [false, true])
    for (const a of [false, true])
      for (const b of [false, true]) {
        const sources = [code('p', p), code('a', a), code('b', b)];
        const output = (p ? a : b) ? 'Yes' : 'No';
        expect(resolve(rename, sources)).toMatchObject({
          status: 'resolved', effects: { rename: output },
        });
        expect(resolve(display, sources)).toMatchObject({
          status: 'resolved', effects: { presentation: {
            output, outputColor: output === 'Yes' ? 'rgb(0, 255, 0)' : 'rgb(255, 0, 0)',
          } },
        });
      }
  for (const source of [rename, display]) {
    const live = [code('p', true), code('a', true)];
    expect(resolve(source, live)?.status).toBe('blocked');
    expect(resolve(source, [...live, code('b', true), code('b', false)])?.status).toBe('blocked');
  }
});
