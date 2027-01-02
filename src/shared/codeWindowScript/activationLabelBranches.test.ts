import { expect, it } from 'vitest';
import {
  resolveCodeWindowNames,
  type CodeWindowScriptInput,
} from './resolveNames';

const script = [
  '$side = BUTTON #"side" STATE',
  'IF ($side=1 OR BUTTON #"backup" STATE=1, $tag=#"wide" + ", left", $tag="In" + #"suffix")',
  'IF (BUTTON #"mark" STATE=1 AND BUTTON #"side" STATE=1, ADD LABEL "Wide":$tag WITH ID "Zone 1")',
  'IF ($side=0 AND BUTTON #"mark" STATE=1, ADD LABEL $tag WITH ID "Zone 1")',
].join('\n');

function code(id: string, name: string): CodeWindowScriptInput {
  return {
    id: 'stable-' + id,
    name,
    native: true,
    textScope: 'native',
    scriptIdentifier: id,
    nativeCode: { allowActivationLabel: true, recording: false },
  };
}

function bind(
  source: string,
  edit?: (buttons: CodeWindowScriptInput[]) => void,
) {
  const buttons = [
    { ...code('mark', 'Mark'), scriptSource: source },
    code('side', 'Side'),
    code('backup', 'Backup'),
    code('wide', 'Outside'),
    code('suffix', 'side'),
  ];
  edit?.(buttons);
  return resolveCodeWindowNames(buttons).get('stable-mark');
}

it.each(['AND', 'OR'])(
  'joins a %s value to grouped and ungrouped writes from one snapshot',
  (op) => {
    const source = script.replace(' OR ', ' ' + op + ' ');
    const rows = source.split('\n');
    for (const text of [
      source,
      [...rows.slice(0, 2), rows[3], rows[2]].join('\n'),
    ]) {
      const result = bind(text);
      if (result?.status !== 'resolved' || !result.effects.activationRules)
        throw Error('Writer unavailable');
      for (const side of [false, true])
        for (const backup of [false, true]) {
          const snapshot = new Map([
            ['stable-side', side],
            ['stable-backup', backup],
          ]);
          const active = result.effects.activationRules.filter((rule) => {
            const ids = rule.requires?.map((term) => term.buttonId) ?? [];
            expect(new Set(ids).size).toBe(ids.length);
            return rule.requires?.every(
              (term) => snapshot.get(term.buttonId) === term.recording,
            );
          });
          const wide = op === 'OR' ? side || backup : side && backup;
          expect(active.map((rule) => rule.label)).toEqual([
            {
              name: wide ? 'Outside, left' : 'Inside',
              group: side ? 'Wide' : '',
              trackingId: 'Zone 1',
            },
          ]);
        }
    }
  },
);

it('validates every text and state input even on paths excluded by the write', () => {
  const one = script.split('\n').slice(0, 3).join('\n');
  expect(bind(one)).toMatchObject({
    status: 'resolved',
    effects: {
      activationRules: [
        {
          label: { name: 'Outside, left' },
          requires: [{ buttonId: 'stable-side', recording: true }],
        },
      ],
    },
  });
  for (const bad of [
    one.replace('suffix', 'missing'),
    one.replace('backup', 'unknown'),
    one.replace('backup', 'side'),
    one.replace('backup', 'mark'),
    one.replace('BUTTON #"side" STATE=1', 'BUTTON "Side" STATE=1'),
    one.replace('$tag="In"', '$other="In"'),
    one.replace('#"suffix"', '$tag'),
    one.replace('#"suffix"', '#"suffix", EXIT'),
    one.replace('#"wide"', 'UNSUPPORTED'),
    one.replace('$side=1 OR', '$side=1 AND BUTTON #"wide" STATE=1 OR'),
    one.replace('AND BUTTON #"side"', 'OR BUTTON #"side"'),
    one.replace('AND BUTTON #"side"', 'AND $side=1 AND BUTTON #"side"'),
    script.replace('$side=0', '$side=1'),
    script.replace('$side=0', 'BUTTON #"backup" STATE=0'),
    script.replace('"Wide":', '$tag:'),
    script.replace('WITH ID "Zone 1"', ''),
  ])
    expect(bind(bad)?.status, bad).toBe('blocked');
  for (const target of ['backup', 'suffix']) {
    expect(
      bind(one, (buttons) => {
        buttons.push({
          ...code('extra', 'Extra'),
          scriptIdentifier: target,
          skipEvaluation: true,
        });
      })?.status,
    ).toBe('blocked');
    expect(
      bind(one, (buttons) => {
        // An unclassified endpoint is not an eligible state or text source.
        buttons.find((b) => b.scriptIdentifier === target)!.skipEvaluation =
          true;
      })?.status,
    ).toBe('blocked');
  }
});

it('keeps the EXIT continuation and validates hidden references before pruning it', () => {
  const source = [
    'IF (BUTTON #"side" STATE=1, $value=BUTTON NAME "wide", $value=CODE ID "Backup")',
    'IF (BUTTON #"side" STATE=1, EXIT)',
    'IF (BUTTON #"mark" STATE=1, ADD LABEL "Remaining":$value WITH ID "one")',
  ].join('\n');
  expect(bind(source)).toMatchObject({
    status: 'resolved',
    effects: {
      activationRules: [
        {
          label: { group: 'Remaining', name: 'backup', trackingId: 'one' },
          requires: [
            { buttonId: 'stable-side', identifier: 'side', recording: false },
          ],
        },
      ],
    },
  });
  expect(bind(source.replace('wide', 'missing'))).toMatchObject({
    status: 'blocked',
    issue: { code: 'missing-id', line: 1 },
  });
  expect(bind(source.replace('Backup', 'Missing'))).toMatchObject({
    status: 'blocked',
    issue: { code: 'missing-name', line: 1 },
  });
});

it('keeps the archived button name and its script ID separate from the internal ID in both arms', () => {
  const source = [
    'IF (BUTTON #"side" STATE=1, $value=$THIS_BUTTON + "/" + $BUTTON_ID, $value=$BUTTON_ID + "/" + $THIS_BUTTON)',
    'IF (BUTTON #"mark" STATE=1, ADD LABEL "Result":$value WITH ID "one")',
  ].join('\n');
  expect(bind(source)).toMatchObject({
    status: 'resolved',
    effects: {
      activationRules: [
        {
          label: { group: 'Result', name: 'Mark/mark', trackingId: 'one' },
          requires: [{ buttonId: 'stable-side', recording: true }],
        },
        {
          label: { group: 'Result', name: 'mark/Mark', trackingId: 'one' },
          requires: [{ buttonId: 'stable-side', recording: false }],
        },
      ],
    },
  });
});

it('chooses one tracked value from two branches using one selector snapshot', () => {
  const source = [
    '$s=BUTTON #"side" STATE',
    'IF (($s=1 AND BUTTON #"backup" STATE=1) OR (BUTTON #"side" STATE=0 AND BUTTON #"wide" STATE=1), $tag="yes", $tag="no")',
    'IF (BUTTON #"mark" STATE=1, ADD LABEL "Side":$tag WITH ID "select")',
  ].join('\n');
  const value = bind(source);
  if (value?.status !== 'resolved' || !value.effects.activationRules)
    throw Error('Selector unavailable');
  for (const side of [false,true])
    for (const backup of [false,true])
      for (const wide of [false,true]) {
        const state = new Map([['stable-side',side],['stable-backup',backup],['stable-wide',wide]]);
        const active = value.effects.activationRules.filter(rule =>
          rule.requires?.every(t => state.get(t.buttonId) === t.recording));
        expect(active.map(r=>r.label)).toEqual([
          {name:(side?backup:wide)?'yes':'no',group:'Side',trackingId:'select'}
        ]);
      }
  for (const invalid of [
    source.replace('STATE=0','STATE=1'),
    source.replace('wide','absent'),
    source.replace('wide','backup'),
    source.replace('#"mark"','#"absent"'),
    source.replace('($s=1','($s=0'),
    source.replace(' AND ', ' OR '),
  ]) expect(bind(invalid)?.status).not.toBe('resolved');
});
