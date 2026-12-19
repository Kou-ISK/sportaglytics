import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { resolveCodeWindowKeys } from '../../../app/codeWindowKeyBindings';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from './codeWindowRuntimeFileGateway';

function open() {
  const bytes = Buffer.from(
    readFileSync(
      'electron/src/sportscodeWindow/state-text.synthetic.b64',
      'utf8',
    ),
    'base64',
  );
  return makeNativeDraft(bytes, 'synthetic').layout;
}

it('binds two self palettes independently, including downstream recording, after Save As', () => {
  const source = open();
  const copy: unknown = JSON.parse(
    JSON.stringify(createCodeWindowFilePayload(source)),
  );
  if (!isCodeWindowFilePayload(copy)) throw Error('bad save');
  for (const layout of [source, copy.layout]) {
    const initial = structuredClone(layout);
    const find = (id: string) =>
      layout.buttons.find((b) => b.scriptIdentifier === id)!;
    const a = find('visitor');
    const b = find('pilot');
    expect(a.scriptSource).toContain('($this_button)');
    for (const active of [[], [a.id], [a.id, b.id], [b.id], []]) {
      const run = resolveRecordingLayout(layout, active);
      const keys = resolveCodeWindowKeys(
        run.layout!.buttons.filter((button) => !run.unavailable.has(button.id)),
        [],
      );
      const ids = [...keys.groups.values()].flat().map((button) => button.id);
      for (const code of [a, b]) {
        expect(ids.filter((id) => id === code.id)).toEqual([code.id]);
        expect(run.statuses.get(code.id)).toEqual({
          status: 'resolved',
          effects: {
            color: active.includes(code.id)
              ? 'rgb(0, 204, 102)'
              : code === b
                ? 'rgb(102, 51, 0)'
                : undefined,
          },
        });
      }
      expect(run.waiting.has(find('fixed').id)).toBe(!active.includes(b.id));
      const label = layout.buttons.find(
        (button) => button.nativeOrigin?.shortcut?.keys === 'Z',
      )!;
      if (active.includes(a.id)) {
        expect(
          run.layout!.buttons.find((button) => button.id === label.id),
        ).toMatchObject({
          type: 'label',
          name: 'Entry',
          labelValue: 'Carry',
        });
      } else expect(run.waiting.has(label.id)).toBe(true);
    }
    expect(layout).toEqual(initial);
  }
});

it('uses saved variables and IDs independent of button order, row name and shortcut', () => {
  const layout = open();
  const code = layout.buttons.find((b) => b.scriptIdentifier === 'pilot')!;
  const fill = layout.buttons.find((b) => b.scriptIdentifier === 'color11')!;
  layout.buttons.reverse();
  code.name = 'Possession A';
  delete code.nativeOrigin!.shortcut;
  code.nativeOrigin!.shortcutReadStatus = 'unassigned';
  fill.scriptIdentifier = 'other77';
  code.scriptSource =
    "// example\r$phase9 = ($this_button)\rif (button $phase9 state = 1, button color #'other77')";
  expect(
    resolveRecordingLayout(layout, [code.id]).statuses.get(code.id),
  ).toMatchObject({
    status: 'resolved',
    effects: { color: 'rgb(0, 204, 102)' },
  });
});

it('rejects unresolved colors, unsafe references and extra actions before registration or dependent STATE', () => {
  const check = (
    mutate: (layout: ReturnType<typeof open>, id: string) => void,
  ) => {
    const layout = open();
    const pilot = layout.buttons.find((b) => b.scriptIdentifier === 'pilot')!;
    mutate(layout, pilot.id);
    for (const active of [[], [pilot.id]]) {
      const run = resolveRecordingLayout(layout, active);
      expect(run.unavailable.has(pilot.id)).toBe(true);
      expect(
        run.unavailable.has(
          layout.buttons.find((b) => b.scriptIdentifier === 'fixed')!.id,
        ),
      ).toBe(true);
      expect(
        run.unavailable.has(
          layout.buttons.find((b) => b.scriptIdentifier === 'interval')!.id,
        ),
      ).toBe(false);
    }
  };
  for (const [from, to] of [
    ['BUTTON $phase', 'BUTTON $other'],
    ['= 1', '= 0'],
    ['color11', 'unknown'],
    ['color12', 'absent'],
    ['color11', 'pilot'],
    ['color11', 'COLOR11'],
    ['color11', 'color11!'],
    [')\nIF', ')\nRENAME "other"\nIF'],
  ])
    check((l, id) => {
      const code = l.buttons.find((b) => b.id === id)!;
      code.scriptSource = code.scriptSource!.replace(from, to);
    });
  check((l, id) => {
    l.buttons.find((b) => b.id === id)!.scriptSource += '\nUNKNOWN "extra"';
  });
  check((l, id) => {
    l.buttons.find((b) => b.id === id)!.name = 'Away input';
  });
  check((l, id) => {
    l.nativeDraft!.links[0].to = l.buttons.find(
      (b) => b.id === id,
    )!.nativeOrigin!.ref;
  });
  check((l) => {
    l.buttons.find((b) => b.scriptIdentifier === 'visitor')!.scriptIdentifier =
      'color12';
  });
  check((l) => {
    l.buttons.find((b) => b.scriptIdentifier === 'color12')!.scriptSource =
      'SHOW "other"';
  });
  check((l) => {
    l.buttons.find(
      (b) => b.scriptIdentifier === 'color11',
    )!.nativeOrigin!.appearance!.fill!.a = 0.5;
  });
});
