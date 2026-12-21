import { readFileSync } from 'node:fs';
import { makeNativeDraft } from '../../../../electron/src/sportscodeWindow/nativeDraft';
import { describe, expect, it } from 'vitest';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../types/settings/coreTypes';
import { parseBatchRenameCsv } from '../../../shared/codeWindowScript/batchRename';
import { resolveRecordingLayout } from '../components/Controls/domain/nativeRecordingEdges';
import { previewBatchRename } from './previewBatchRename';

const native = (
  ref: number,
  name: string,
  identifier: string,
  label = false,
): CodeWindowButton => ({
  type: 'native',
  id: 'native-ref-' + ref,
  name,
  scriptIdentifier: identifier,
  x: 0,
  y: 0,
  width: 80,
  height: 25,
  nativeOrigin: {
    ref,
    kind: label ? 1 : 0,
    role: label ? 'label' : 'code',
    ...(label ? { secondaryName: 'Original' } : {}),
  },
});
const source: CodeWindowLayout = {
  id: 'work',
  name: 'Match',
  canvasWidth: 500,
  canvasHeight: 400,
  buttons: [
    native(1, 'Old', 'owner'),
    native(2, 'Old', 'phase', true),
    { ...native(3, '', 'record'), scriptSource: 'RENAME #"owner" + " run"' },
    {
      ...native(4, '', 'result', true),
      scriptSource: 'RENAME #"owner" + " won"\nRENAME GROUP #"phase"',
    },
    { ...native(5, 'Blocked', 'other'), scriptSource: 'UNKNOWN' },
  ],
  nativeDraft: {
    format: 'sportscode-edit-only-v1',
    offsetX: 0,
    offsetY: 0,
    omittedWindowFields: [],
    omittedButtonFields: [],
    omittedLinkFields: [],
    omittedScriptFields: [],
    fallbackRefs: [],
    links: [],
  },
};
function plan(layout: CodeWindowLayout, rows: string) {
  const parsed = parseBatchRenameCsv(',Current\n' + rows);
  if (!parsed.ok) throw Error(parsed.error);
  return previewBatchRename(layout, parsed.value, 0);
}

describe('native working document batch naming', () => {
  it('previews both direct and derived names and only persists two authored titles', () => {
    const original = structuredClone(source);
    const result = plan(source, 'phase,Direction\nowner,"A, B"');
    if (!result.ok) throw Error(result.error);
    expect(result.recordings.map((r) => r.after)).toEqual([
      'コード「A, B」',
      'ラベル「Original / Direction」',
      'コード「A, B run」',
      'ラベル「Direction / A, B won」',
    ]);
    expect(result.next.buttons).toEqual(
      source.buttons.map((b, i) =>
        i < 2 ? { ...b, name: i === 0 ? 'A, B' : 'Direction' } : b,
      ),
    );
    expect(result.next.nativeDraft).toBe(source.nativeDraft);
    const reopened = resolveRecordingLayout(
      JSON.parse(JSON.stringify(result.next)),
    );
    expect(reopened.layout?.buttons[3]).toMatchObject({
      type: 'label',
      labelValue: 'A, B won',
      name: 'Direction',
    });
    expect([...reopened.unavailable]).toEqual(['native-ref-5']);
    expect(source).toEqual(original);
  });
  it('fails closed on missing provenance, duplicate object identities, or unknown links', () => {
    const original = structuredClone(source);
    const invalid: CodeWindowLayout[] = [
      { ...source, nativeDraft: undefined },
      {
        ...source,
        buttons: [
          ...source.buttons,
          { ...native(1, 'Fake', 'fake'), id: 'opaque' },
        ],
      },
      {
        ...source,
        buttons: [
          ...source.buttons,
          { ...native(7, 'Fake', 'fake'), id: 'native-ref-1' },
        ],
      },
      {
        ...source,
        buttons: [
          { ...source.buttons[0], id: 'native-ref-88' },
          ...source.buttons.slice(1),
        ],
      },
      {
        ...source,
        nativeDraft: {
          ...source.nativeDraft!,
          links: [{ kind: 1, ref: 49, from: 1, to: 5, unresolved: false }],
        },
      },
    ];
    for (const layout of invalid)
      expect(plan(layout, 'phase,New\nowner,Next').ok).toBe(false);
    for (const id of ['record', 'other', 'native-ref-1', 'Old', 'absent'])
      expect(plan(source, 'phase,New\n' + id + ',Next').ok).toBe(false);
    expect(source).toEqual(original);
  });
  it('guards named PUSH, SHOW and label references but allows literal descriptions', () => {
    for (const scriptSource of [
      'if (button "A" state=1, PUSH BUTTON DOWN)',
      'SHOW BUTTON "A" STATE',
      '$s = BUTTON "A" STATE\n$v = "OK"\nIF ($s=1, ADD LABEL $v WITH ID "x")',
    ]) {
      const layout = { ...source, buttons: [
        native(1, 'A', 'first'), native(2, 'B', 'second'),
        { ...native(3, 'Result', 'result'), scriptSource },
      ] };
      expect(plan(layout, 'first,B\nsecond,A')).toMatchObject({
        ok: false, error: expect.stringContaining('STATE'),
      });
      layout.buttons[2].scriptSource = "SHOW 'BUTTON \"A\" STATE'";
      expect(plan(layout, 'first,B\nsecond,A').ok).toBe(true);
    }
  });
  it('does not silently retarget literal STATE or substitute values into source text', () => {
    const layout = {
      ...source,
      buttons: [
        native(1, 'A', 'first'),
        native(2, 'B', 'second'),
        {
          ...native(3, 'Result', 'result', true),
          scriptSource: '$s = BUTTON "A" STATE\nIF ($s = 1, RENAME "OK")',
        },
      ],
    };
    expect(plan(layout, 'first,B\nsecond,A')).toMatchObject({
      ok: false,
      error: expect.stringContaining('STATE'),
    });
    const literal = plan(source, 'owner,RENAME #other');
    if (!literal.ok) throw Error(literal.error);
    expect(literal.recordings.map(({ id, after }) => [id, after])).toEqual([
      ['native-ref-1', 'コード「RENAME #other」'],
      ['native-ref-3', 'コード「RENAME #other run」'],
      ['native-ref-4', 'ラベル「Old / RENAME #other won」'],
    ]);
  });
  it('rejects the entire set if a dependent program would stop resolving', () => {
    expect(plan(source, 'phase,Ok\nowner,' + 'x'.repeat(4096))).toMatchObject({
      ok: false,
      error: expect.stringContaining('使用可否'),
    });
  });
});

it('plans the exact archived code, grouped label and ID references used by the desktop workflow', () => {
  const bytes = Buffer.from(
    readFileSync(
      new URL(
        '../../../../electron/src/sportscodeWindow/batch-names.synthetic.b64',
        import.meta.url,
      ),
      'utf8',
    ),
    'base64',
  );
  const { layout } = makeNativeDraft(bytes, 'Fixture');
  const original = JSON.stringify(layout);
  const invalid = plan(layout, 'visitor,North\nphase,Bad\nanchor,Linked');
  expect(invalid).toMatchObject({
    ok: false,
    error: expect.stringContaining('anchor'),
  });
  const valid = plan(layout, 'visitor,South\nphase,Outcome\nanchor,');
  if (!valid.ok) throw Error(valid.error);
  expect(valid.changes).toHaveLength(2);
  expect(valid.recordings.map((r) => r.after)).toEqual(
    expect.arrayContaining([
      'コード「South Lineout」',
      'ラベル「Outcome / South Throw」',
    ]),
  );
  const projected = resolveRecordingLayout(valid.next);
  expect(projected.unavailable.has(layout.buttons[0].id)).toBe(true);
  expect(valid.next.buttons.slice(-2)).toEqual(layout.buttons.slice(-2));
  expect(JSON.stringify(layout)).toBe(original);
});
