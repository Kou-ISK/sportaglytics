import { describe, expect, it } from 'vitest';
import {
  compileCodeWindowTextProgram,
  compileNativeCodeTitle,
  evaluateCodeWindowTextProgram,
  type ScriptButtonName,
} from './textProgram';

const run = (source: string, buttons: ScriptButtonName[], name?: string) => {
  const compiled = compileCodeWindowTextProgram(source);
  return compiled.ok
    ? evaluateCodeWindowTextProgram(compiled.value, buttons, name)
    : compiled;
};

describe('bounded Code Window text script', () => {
  it('evaluates team references from exact stable IDs rather than display names', () => {
    const source = '$row = "Phase – " + #"away"\r\nRENAME $row';
    const buttons = [
      { identifier: 'away', name: '京・ジュニア' },
      { identifier: 'other', name: 'away' },
    ];
    expect(run(source, buttons)).toEqual({
      ok: true,
      value: { rename: 'Phase – 京・ジュニア' },
    });
    buttons[0].name = 'Next opposition';
    expect(run(source, buttons)).toEqual({
      ok: true,
      value: { rename: 'Phase – Next opposition' },
    });
  });

  it('accepts the alternate archive spelling and whole-line comments only', () => {
    const ids = [{ identifier: 'test-id', name: 'Away' }];
    expect(
      run(
        '// ignored: ) " +\n$value = BUTTON NAME #"test-id"\nRENAME $value',
        ids,
      ),
    ).toEqual({ ok: true, value: { rename: 'Away' } });
    expect(run('RENAME "Away" // unknown trailing syntax', ids)).toMatchObject({
      ok: false,
      issue: { code: 'unsupported' },
    });
  });

  it('keeps display output distinct from the renamed button, including non-team refs', () => {
    expect(
      run(
        "  $player = Button Name 'player 7'\n\nrename 'Catch: ' + $player\nshow 'Ready' ",
        [{ identifier: 'player 7', name: '伊藤' }],
      ),
    ).toEqual({
      ok: true,
      value: { rename: 'Catch: 伊藤', show: 'Ready' },
    });
  });

  it('does not fall back to a same-named button or arbitrarily pick duplicate IDs', () => {
    const source = 'rename "do not apply this"\nshow #"p1"';
    expect(run(source, [{ name: 'p1' }])).toEqual({
      ok: false,
      issue: { line: 2, code: 'missing-id', identifier: 'p1' },
    });
    expect(
      run(source, [
        { identifier: 'p1', name: 'A' },
        { identifier: 'p1', name: 'B' },
      ]),
    ).toEqual({
      ok: false,
      issue: { line: 2, code: 'ambiguous-id', identifier: 'p1' },
    });
  });

  it('rejects unknown effects, unqualified cross-window fallback and broken expressions', () => {
    for (const source of [
      'rename "No partial effect"\nADD LABEL "Result":"Won"',
      'rename BUTTON NAME "p1" IN WINDOW "Other"',
      'show @"p1"',
    ]) {
      expect(run(source, [])).toMatchObject({
        ok: false,
        issue: { code: 'unsupported' },
      });
    }
    expect(run('rename "one" +', [])).toEqual({
      ok: false,
      issue: { line: 1, code: 'syntax' },
    });
    expect(run('rename $notDefined', [])).toEqual({
      ok: false,
      issue: { line: 1, code: 'undefined-variable' },
    });
  });

  it('reads the current button name from the input snapshot and rejects assigning the built-in', () => {
    expect(run('show "Original: " + $THIS_BUTTON', [], 'Initial')).toEqual({
      ok: true,
      value: { show: 'Original: Initial' },
    });
    expect(run('$THIS_BUTTON = "not supported"', [], 'Initial')).toMatchObject({
      ok: false,
      issue: { code: 'unsupported' },
    });
  });

  it('bounds source and expanded text without truncating either', () => {
    expect(run('Rename "' + 'A'.repeat(17_000) + '"', [])).toMatchObject({
      ok: false,
      issue: { code: 'limit' },
    });
    expect(
      run('rename #"a" + #"a"', [{ identifier: 'a', name: 'A'.repeat(2050) }]),
    ).toMatchObject({ ok: false, issue: { code: 'limit' } });
  });
});

it('keeps authored label values and group names as distinct effects', () => {
  expect(
    run('RENAME "Value"\nRENAME GROUP #"x"', [
      { identifier: 'x', name: 'Group' },
    ]),
  ).toEqual({
    ok: true,
    value: { rename: 'Value', renameGroup: 'Group' },
  });
  expect(
    run(
      'RENAME GROUP "Group"\nif (button #\'x\' state = 1, RENAME "Value")',
      [],
    ),
  ).toMatchObject({
    ok: false,
    issue: { line: 2, code: 'unsupported' },
  });
});

it('limits opacity to a standalone native label program with an eligible Code ID', () => {
  const script = 'IF (BUTTON #"code" STATE = 0, BUTTON OPACITY 1, BUTTON OPACITY 77)';
  for (const mode of [false, true])
    expect(compileCodeWindowTextProgram(script, mode).ok).toBe(false);
  const compiled = compileCodeWindowTextProgram(script, 'native');
  if (!compiled.ok) throw Error('Expected a supported opacity program');
  for (const recording of [true, false]) {
    const button = { identifier: 'code', name: 'Run', native: true, recording };
    expect(evaluateCodeWindowTextProgram(compiled.value, [button], '', true))
      .toEqual({ ok: true, value: { opacity: recording ? 0.77 : 0.01 } });
  }
});

describe('one native opacity guard preceding label text', () => {
  const opacity = 'IF (button #"x" STATE = 1 OR button #"y" STATE = 1, BUTTON OPACITY 100, BUTTON OPACITY 15)';
  const text = [
    '$a = ""',
    'if (button #"x" state = 1, $a = "A")',
    'if (button #"y" state = 1, $a = "B")',
    'RENAME $a',
    'SHOW $a',
  ].join('\n');
  const evaluate = (script: string, x: boolean, y: boolean) => {
    const parsed = compileCodeWindowTextProgram(script, 'native');
    return parsed.ok
      ? evaluateCodeWindowTextProgram(parsed.value, [
          { name: 'Same', identifier: 'x', recording: x, native: true },
          { name: 'Same', identifier: 'y', recording: y, native: true },
        ], 'Archived', true)
      : parsed;
  };

  const color = 'if (button #"x" state = 0, BUTTON COLOR (0, 50, 100), button color(100,0,0))';

  it('accepts percentage RGB literals only for native labels, without granting recording', () => {
    const literal = 'BUTTON COLOR (100, 50, 1)';
    expect(evaluate(literal, true, true)).toEqual({ ok: true, value: { color: 'rgb(255, 128, 3)' } });
    for (const source of [literal, color]) {
      expect(compileCodeWindowTextProgram(source).ok).toBe(false);
      expect(compileCodeWindowTextProgram(source, true).ok).toBe(false);
    }
    expect(evaluate(color, false, true)).toEqual({ ok: true, value: { color: 'rgb(0, 128, 255)' } });
    for (const script of [[color, opacity, text], [opacity, color, text]]) {
      const program = script.join('\n');
      expect(evaluate(program, true, false)).toMatchObject({
        ok: true, value: { color: 'rgb(255, 0, 0)', opacity: 1, rename: 'A' },
      });
      expect(evaluate(program, false, false)).toMatchObject({
        ok: true, value: { color: 'rgb(0, 128, 255)', opacity: 0.15, rename: '', inactiveState: { writesValue: true } },
      });
      expect(evaluate(program, true, true).ok).toBe(false);
    }
  });

  it('rejects the entire program for missing IDs, malformed or ambiguous colors, even in the unused arm', () => {
    for (const replacement of ['101', '-1', '1.5', '100%', '0,1', '"1"', 'url()', '$x', '']) {
      expect(evaluate(color.replace('100,0,0', replacement + ',0,0') + '\n' + text, false, true).ok).toBe(false);
    }
    for (const script of [
      color.replace('"x"', '"missing"'),
      color.replace(', button color(100,0,0)', ''),
      color.replace('button color(100,0,0)', 'RENAME "bad"'),
      color.replace('state = 0', 'state = 0 OR button #"x" state = 1'),
      color + ', BUTTON COLOR (1,1,1)',
      color + '\n' + color,
      'BUTTON COLOR (0,0,0)\n' + text,
      text + '\n' + color,
      color + '\nUNSUPPORTED',
    ]) expect(evaluate(script, false, true).ok).toBe(false);
  });

  it('keeps visual matches independent from naming and discards conflicting effects', () => {
    const mixed = opacity + '\n' + text;
    expect(evaluate(mixed, false, false)).toMatchObject({
      ok: true, value: { opacity: 0.15, rename: '', inactiveState: { writesValue: true } },
    });
    expect(evaluate(mixed, true, false)).toEqual({
      ok: true, value: { opacity: 1, rename: 'A', show: 'A', stateDependent: true },
    });
    expect(evaluate(mixed, false, true)).toEqual({
      ok: true, value: { opacity: 1, rename: 'B', show: 'B', stateDependent: true },
    });
    expect(evaluate(mixed, true, true).ok).toBe(false);
    const group = opacity + '\nIF (button #"x" STATE = 1, RENAME GROUP "Active")';
    expect(evaluate(group, false, true)).toMatchObject({
      ok: true, value: { opacity: 1, rename: '', inactiveState: { writesGroup: true } },
    });
    expect(evaluate(group, true, false)).toMatchObject({
      ok: true, value: { opacity: 1, renameGroup: 'Active' },
    });
  });

  it('applies AND to both visuals independently of label recording and checks dormant operands', () => {
    const when = 'button #"x" STATE=1 AND button #"y" STATE=0';
    const paint = 'IF (' + when + ', BUTTON COLOR (100,0,0), BUTTON COLOR (0,0,100))';
    const fade = 'IF (' + when + ', BUTTON OPACITY 100, BUTTON OPACITY 40)';
    const label = 'IF (' + when + ', RENAME "In")';
    const script = [paint, fade, label].join('\n');
    expect(evaluate(script, true, false)).toEqual({
      ok: true, value: { color: 'rgb(255, 0, 0)', opacity: 1, rename: 'In', stateDependent: true },
    });
    for (const [x, y] of [[true, true], [false, false], [false, true]]) {
      expect(evaluate(script, x, y)).toEqual({
        ok: true, value: { color: 'rgb(0, 0, 255)', opacity: 0.4, rename: '',
          stateDependent: true, inactiveState: { writesValue: true, writesGroup: false } },
      });
    }
    expect(evaluate(script.replace('"y"', '"absent"'), false, false)).toMatchObject({
      ok: false, issue: { line: 1, code: 'missing-id' },
    });
    expect(evaluate(script.replace('RENAME "In"', 'RUN "unknown"'), true, false).ok).toBe(false);
  });

  it('rejects unknown OR operands, invalid branches and repeated or misplaced opacity', () => {
    for (const line of [
      opacity.replace('"y"', '"missing"'),
      opacity.replace('"y"', '"x"'),
      opacity.replace(' OR ', ' AND ').replace('"y"', '"x"'),
      opacity.replace('15)', '0)'),
      opacity + '\n' + opacity,
      text + '\n' + opacity,
      opacity + '\nUNSUPPORTED',
    ]) {
      expect(evaluate(line + '\n' + text, true, false).ok).toBe(false);
    }
    expect(evaluate(opacity + '\nRENAME "fallback"', false, false).ok).toBe(false);
    expect(compileCodeWindowTextProgram(opacity + '\n' + text, true).ok).toBe(false);
  });
});

it('accepts only quoted ASCII alphanumeric palette IDs for native labels', () => {
  for (const source of ["BUTTON COLOR #'A12'", 'button color #"b7"']) {
    expect(compileCodeWindowTextProgram(source, 'native').ok).toBe(true);
    expect(compileCodeWindowTextProgram(source, true).ok).toBe(false);
    expect(compileCodeWindowTextProgram(source).ok).toBe(false);
  }
  for (const operand of [
    '#""', '#"x y"', '#"x_y"', '#"漢字"', '#"A-2"', '#"A1\'', 'A2', '#A2', '$id',
    '#"A" + "1"', '#"A" #1', '#"A"\nSHOW "bad"',
  ]) expect(compileCodeWindowTextProgram('BUTTON COLOR ' + operand, 'native').ok).toBe(false);
});

describe('native paired STATE rename and palette', () => {
  const program = [
    '$a = "From " + #"X" + "!"',
    '$b = "From " + #"Y" + "!"',
    'if (button #"X" state=1, RENAME $a)',
    'if (button #"X" state=1, BUTTON COLOR #"c1")',
    "if (button #'Y' state=1, RENAME $b)",
    "if (button #'Y' state=1, BUTTON COLOR #'c2')",
  ];
  const source = program.join('\n');
  const runNative = (x: boolean, y: boolean, script = source) => {
    const compiled = compileCodeWindowTextProgram(script, 'native');
    if (!compiled.ok) return compiled;
    return evaluateCodeWindowTextProgram(compiled.value, [
      { identifier: 'X', name: 'One', recording: x, native: true },
      { identifier: 'Y', name: 'Two', recording: y, native: true },
      { identifier: 'c1', name: 'Palette', native: true, paletteFill: { r: 1, g: 0, b: 0, a: 1 } },
      { identifier: 'c2', name: 'Palette', native: true, paletteFill: { r: 0, g: 0, b: 1, a: 1 } },
    ], 'Archived', true);
  };
  it('resolves a single pair in either order, never retains a prior color or picks a winner', () => {
    for (const s of [source, [...program.slice(0, 2), ...program.slice(4), ...program.slice(2, 4)].join('\n')]) {
      expect(runNative(true, false, s)).toEqual({
        ok: true, value: { rename: 'From One!', color: 'rgb(255, 0, 0)', stateDependent: true },
      });
      expect(runNative(false, true, s)).toEqual({
        ok: true, value: { rename: 'From Two!', color: 'rgb(0, 0, 255)', stateDependent: true },
      });
      expect(runNative(true, true, s).ok).toBe(false);
      expect(runNative(false, false, s)).toEqual({
        ok: true, value: { rename: '', stateDependent: true, inactiveState: { writesValue: true, writesGroup: false } },
      });
    }
    expect(runNative(true, false, source.replace("'c2'", "'missing'"))).toMatchObject({
      ok: false, issue: { code: 'missing-id', line: 6, identifier: 'missing' },
    });
  });
  it('matches the exact saved state ID without dropping separators or widening palette IDs', () => {
    const script = source.replaceAll('"X"', '"team_1"');
    const plan = compileCodeWindowTextProgram(script, 'native');
    if (!plan.ok) throw Error(plan.issue.code);
    expect(evaluateCodeWindowTextProgram(plan.value, [
      {identifier: 'team_1', name: 'Home', recording: true, native: true},
      {identifier: 'team1', name: 'Other', recording: false, native: true},
      {identifier: 'Y', name: 'Away', recording: false, native: true},
      {identifier: 'c1', name: 'Red', native: true, paletteFill: {r:1,g:0,b:0,a:1}},
      {identifier: 'c2', name: 'Blue', native: true, paletteFill: {r:0,g:0,b:1,a:1}},
    ], 'Archived', true)).toMatchObject({ok:true,value:{rename:'From Home!',color:'rgb(255, 0, 0)'}});
    expect(compileCodeWindowTextProgram(script.replace('c1','c_1'), 'native').ok).toBe(false);
  });
  it('requires all guarded groups, names and colors to describe the same Code', () => {
    const first = 'if (button #"X" state=1, RENAME GROUP "Lane, 1")';
    const second = 'if (button #"Y" state=1, RENAME GROUP "Lane 2")';
    const grouped = [...program.slice(0, 2), first, ...program.slice(2, 4), second,
      ...program.slice(4)].join('\n');
    const rgb = grouped.replace('#"c1"', '(0,20,80)').replace("#'c2'", '(100,40,0)');
    expect(runNative(false, true, grouped)).toEqual({
      ok: true, value: { rename: 'From Two!', renameGroup: 'Lane 2', color: 'rgb(0, 0, 255)', stateDependent: true },
    });
    expect(runNative(true, false, rgb)).toEqual({
      ok: true, value: { rename: 'From One!', renameGroup: 'Lane, 1', color: 'rgb(0, 51, 204)', stateDependent: true },
    });
    expect(runNative(false, false, rgb)).toMatchObject({
      ok: true, value: { inactiveState: { writesGroup: true, writesValue: true } },
    });
    expect(runNative(true, true, rgb).ok).toBe(false);
    for (const bad of [
      rgb.replace(first, ''), rgb.replace(second, ''), rgb + '\n' + second,
      rgb.replace(first, first + '\n' + first),
      rgb.replace(first, first.replace('"X"', '"Y"')),
      rgb.replace(second, second.replace('state=1', 'state=0')),
      rgb.replace('"Lane 2"', '" "'), rgb.replace('"Lane 2"', '$a'),
      rgb.replace('(100,40,0)', '(101,40,0)'), rgb.replace('(100,40,0)', '(100,40,0) extra'),
      rgb.replace('RENAME $b', 'RENAME $a'), rgb + '\nUNKNOWN',
    ]) expect(runNative(true, false, bad).ok, bad).toBe(false);
    expect(compileCodeWindowTextProgram(rgb, true).ok).toBe(false);
    expect(compileCodeWindowTextProgram(rgb).ok).toBe(false);
  });
  it('binds group, name and color to the same positive ID and every exclusion', () => {
    const when = 'button #"Y" state=0 AND button #"X" state=1';
    const other = 'button #"Y" state=1 AND button #"X" state=0';
    const labels = [
      '$a = "For " + #"X"',
      '$b = #"Y" + " out"',
      'IF (' + when + ', RENAME GROUP "Home")',
      'IF (' + when + ', RENAME $a)',
      'IF (' + when + ', BUTTON COLOR #"c1")',
      'IF (' + other + ', RENAME GROUP "Away")',
      'IF (' + other + ', RENAME $b)',
      'IF (' + other + ', BUTTON COLOR #"c2")',
    ];
    const script = labels.join('\n');
    expect(runNative(true, false, script)).toEqual({
      ok: true, value: { rename: 'For One', renameGroup: 'Home', color: 'rgb(255, 0, 0)', stateDependent: true },
    });
    expect(runNative(false, true, script)).toEqual({
      ok: true, value: { rename: 'Two out', renameGroup: 'Away', color: 'rgb(0, 0, 255)', stateDependent: true },
    });
    for (const both of [true, false]) {
      expect(runNative(both, both, script)).toEqual({
        ok: true, value: { rename: '', stateDependent: true, inactiveState: { writesGroup: true, writesValue: true } },
      });
    }
    for (const bad of [
      script.replace(when, 'button #"X" state=1'),
      script.replace(labels[4], labels[4].replace('"Y"', '"X"')),
      script.replaceAll(when, when.replace('AND', 'OR')),
      script.replaceAll(when, when.replace('state=0', 'state=1')),
      script.replaceAll(when, when.replace('state=1', 'state=0')),
      script.replaceAll(when, when.replace('"Y"', '"X"')),
      script.replaceAll(other, other.replace('"X"', '"missing"')),
      script.replaceAll(other, other.replace('#"X"', '"One"')),
      script.replace('$a = "For " + #"X"', '$a = "For " + #"Y"'),
      script.replace('$b = #"Y" + " out"', '$b = #"Y" + #"X"'),
      script + '\nADD LABEL "extra"',
    ]) expect(runNative(true, false, bad).ok, bad).toBe(false);
    const withoutGroup = labels.filter(line => !line.includes('GROUP')).join('\n');
    // Native Code may use the same state checks but never write a label group.
    expect(compileNativeCodeTitle(script).ok).toBe(false);
    const compiled = compileNativeCodeTitle(withoutGroup);
    if (!compiled.ok) throw Error('Expected a paired Code title');
    for (const [x, y, id, rename] of [
      [true, false, 'X', 'For One'], [false, true, 'Y', 'Two out'],
      [false, false, undefined, ''], [true, true, undefined, ''],
    ] as const) {
      const result = evaluateCodeWindowTextProgram(compiled.value, [
        { identifier: 'X', name: 'One', recording: x, native: true },
        { identifier: 'Y', name: 'Two', recording: y, native: true },
        { identifier: 'c1', name: 'Red', native: true, paletteFill: { r: 1, g: 0, b: 0, a: 1 } },
        { identifier: 'c2', name: 'Blue', native: true, paletteFill: { r: 0, g: 0, b: 1, a: 1 } },
      ], '', true, {});
      if (!result.ok) throw Error('Expected a known Code state');
      expect(result.value.codeGuard).toBe(id);
      expect(result.value.rename).toBe(rename);
      expect(Boolean(result.value.inactiveState)).toBe(!id);
    }
    for (const bad of [
      withoutGroup.replace(when, 'button #"X" state=1'),
      withoutGroup.replaceAll(when, when.replace('AND', 'OR')),
      withoutGroup.replaceAll(when, when.replace('state=0', 'state=1')),
      withoutGroup.replaceAll(when, when.replace('state=1', 'state=0')),
      withoutGroup.replaceAll(when, when.replace('"Y"', '"X"')),
    ]) expect(compileNativeCodeTitle(bad).ok, bad).toBe(false);
    expect(compileCodeWindowTextProgram(withoutGroup, true).ok).toBe(false);
  });

  it('requires complete and unambiguous same-code pairs and rejects local and mixed programs', () => {
    for (const s of [
      source.replace('RENAME $a', 'RENAME $b'),
      source.replace('state=1', 'state=0'),
      source.replace('"X" state=1, BUTTON', '"Y" state=1, BUTTON'),
      source.replace('"X" state=1, BUTTON', '"X" state=1 OR button #"Y" state=1, BUTTON'),
      source.replace('"X" +', '"Y" +'),
      source.replace("'Y' state=1, BUTTON", "'Y' state=0, BUTTON"),
      source.replace('BUTTON COLOR #"c1"', 'BUTTON COLOR (100,0,0)'),
      source.replace('RENAME $a', 'RENAME GROUP $a'),
      source.replace('$b =', '$a ='),
      program.slice(0, -1).join('\n'),
      source + '\nSHOW $b',
      source + '\n' + program[5],
      source + '\nUNKNOWN',
    ]) expect(compileCodeWindowTextProgram(s, 'native').ok, s).toBe(false);
    expect(compileCodeWindowTextProgram(source, true).ok).toBe(false);
    expect(compileCodeWindowTextProgram(source).ok).toBe(false);
  });
});

describe('native BUTTON STATE operands', () => {
  const read = (source: string, buttons: ScriptButtonName[]) => {
    const parsed = compileCodeWindowTextProgram(source, 'native');
    return parsed.ok ? evaluateCodeWindowTextProgram(parsed.value, buttons, '', true) : parsed;
  };
  const byName = { name: 'Phase A', native: true, recording: true };
  const byId = { identifier: 'Phase A', name: 'Other', native: true, recording: false };
  const source = [
    '$phase = button "Phase A" state',
    "$opponent = BUTTON #'Phase A' STATE",
    'IF ($phase = 1 AND $opponent = 0, RENAME "First", RENAME "Other")',
    'IF (BUTTON "Phase A" STATE = 1, RENAME GROUP "On", RENAME GROUP "Off")',
  ].join('\n');

  it('distinguishes names from IDs without requiring an ID on the named Code', () => {
    expect(read(source, [byId, byName])).toMatchObject({
      ok: true, value: { stateDependent: true, rename: 'First', renameGroup: 'On' },
    });
    expect(read(source, [byName, { ...byId, recording: true }])).toMatchObject({
      ok: true, value: { rename: 'Other', renameGroup: 'On' },
    });
    expect(read(source, [{ ...byName, recording: false }, byId])).toMatchObject({
      ok: true, value: { rename: 'Other', renameGroup: 'Off' },
    });
    expect(read(source, [byId])).toMatchObject({ ok: false, issue: { code: 'missing-name' } });
    expect(read(source, [byName])).toMatchObject({ ok: false, issue: { code: 'missing-id' } });
    expect(read(source, [byName, byName, byId])).toMatchObject({
      ok: false, issue: { code: 'ambiguous-name' },
    });
    expect(read(source, [byName, byId, byId])).toMatchObject({
      ok: false, issue: { code: 'ambiguous-id' },
    });
  });

  it('checks even short-circuited operands and never interprets unknown as stopped', () => {
    const script = 'IF (button "Phase A" state=1 OR button "Other" state=0, RENAME "Yes")';
    for (const other of [{ ...byId, native: false }, { ...byId, recording: undefined }]) {
      expect(read(script, [byName, other])).toMatchObject({ ok: false, issue: { code: 'unavailable-name' } });
    }
    expect(read(script, [byName])).toMatchObject({ ok: false, issue: { code: 'missing-name' } });
    expect(compileCodeWindowTextProgram(script, true).ok).toBe(false);
    expect(compileCodeWindowTextProgram(source, true).ok).toBe(false);
  });

  it('keeps numeric reads immutable, bounded and separate from text and host expressions', () => {
    const declaration = '$x = button "Phase A" state\n';
    const condition = 'IF ($x=1, RENAME "Yes")';
    for (const script of [
      condition, declaration + 'RENAME "Unused"',
      declaration + declaration + condition, declaration + '$X = ""\n' + condition,
      declaration + condition + '\nSHOW $x', declaration + condition + '\nRENAME $x',
      declaration + 'IF ($x=2, RENAME "Bad")',
      declaration + 'IF ($x = 1, RENAME "Hi")\nUNKNOWN "No"',
      declaration + 'IF ($x+1=1, RENAME "Bad")',
      declaration + 'IF ($x=1, $x="changed")\nRENAME $x',
      '$THIS_BUTTON = BUTTON "Phase A" STATE\nIF ($THIS_BUTTON=1, RENAME "Bad")',
      'IF (button " " state = 0, RENAME "Bad")',
      declaration + 'IF ($x=1, RENAME "Hi")\n$late=button "Other" state',
    ]) expect(read(script, [byName, byId]).ok, script).toBe(false);
    const large = Array.from({ length: 33 }, (_, i) => declaration.replace('$x', '$x' + i)).join('');
    expect(read(large, [byName])).toMatchObject({ ok: false, issue: { code: 'limit' } });
    expect(read(declaration + condition + '\nSHOW "$x"', [byName])).toMatchObject({
      ok: true, value: { show: '$x', rename: 'Yes' },
    });
  });
});
