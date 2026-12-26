import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { makeNativeDraft } from '../../../../../../electron/src/sportscodeWindow/nativeDraft';
import { reconcileNativeDraft } from '../../../../../../electron/src/sportscodeWindow/reconcileNativeDraft';
import { isCodingPanelWindowCommand } from '../../../../../types/ipc/codingPanelWindow';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import { linkedStateReads } from '../domain/linkedStateNotice';
import { resolveCodeWindowKeys } from '../../../app/codeWindowKeyBindings';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
} from './codeWindowRuntimeFileGateway';

const open = (name = 'flagged-title') =>
  makeNativeDraft(
    Buffer.from(
      readFileSync(
        'electron/src/sportscodeWindow/' + name + '.synthetic.b64',
        'utf8',
      ),
      'base64',
    ),
    'Synthetic',
  ).layout;
const reload = (value: unknown) => {
  const file: unknown = JSON.parse(JSON.stringify(value));
  if (!isCodeWindowFilePayload(file)) throw new Error('Rejected working file');
  return file.layout;
};
const flags = (layout: ReturnType<typeof open>) =>
  layout.buttons.map((b) => b.nativeOrigin?.scriptRegularExpression);

it('keeps direct booleans distinct from absent, integer zero and a UID pointing to false', () => {
  const raw = open('mixed-flags');
  const observed = [
    true,
    undefined,
    'unreadable',
    'unreadable',
    false,
    false,
    false,
  ];
  expect(flags(raw)).toEqual(observed);
  const restored = reload(createCodeWindowFilePayload(raw));
  expect(flags(restored)).toEqual(observed);
  const [target, first, second] = restored.buttons;
  const view = resolveRecordingLayout(restored, [first.id]);
  for (const b of [target, second]) {
    expect(view.unavailable.has(b.id)).toBe(true);
    expect(view.nativeIssues.get(b.id)).toContain('スクリプト設定');
  }
  const invalid = structuredClone(restored);
  expect(
    isCodeWindowFilePayload({
      version: 4,
      layout: {
        ...invalid,
        buttons: invalid.buttons.map((b) => ({
          ...b,
          nativeOrigin: { ...b.nativeOrigin, scriptRegularExpression: 0 },
        })),
      },
    }),
  ).toBe(false);
});

it('reads saved names separately from images and leaves the unknown data controls inert', () => {
  const raw = open();
  expect(raw.nativeDraft?.omittedScriptFields).toEqual([
    'script_regular_expression',
  ]);
  expect(flags(raw)).toEqual(Array(7).fill(false));
  expect(
    isCodingPanelWindowCommand({
      type: 'save-layout',
      layout: raw,
      saveAs: true,
    }),
  ).toBe(true);
  const edited = reload(createCodeWindowFilePayload(raw));
  edited.buttons[4].name = 'West';
  const cold = reload(createCodeWindowFilePayload(edited));
  expect(flags(cold)).toEqual(flags(raw));
  for (const layout of [raw, cold]) {
    const [target, first, second, south, north] = layout.buttons;
    for (const b of [south, north]) {
      expect(b.nativeOrigin?.appearance?.image).toBeDefined();
      expect(b.nativeOrigin?.sourceTiming).toMatchObject({
        lagReactive: true,
        lagEnabled: false,
      });
    }
    const view = resolveRecordingLayout(layout, [first.id]);
    expect(view.statuses.get(target.id)).toMatchObject({
      status: 'resolved',
      effects: {
        rename: layout === raw ? 'View North!' : 'View West!',
        color: 'rgb(255, 204, 0)',
      },
    });
    expect(
      resolveRecordingLayout(layout, [second.id]).statuses.get(target.id),
    ).toMatchObject({ status: 'resolved', effects: { rename: 'View South!' } });
    expect(view.recordingRoutes).toBeUndefined();
    const keys = [
      ...resolveCodeWindowKeys(
        view.layout!.buttons.filter((b) => !view.unavailable.has(b.id)),
        [],
      ).groups.values(),
    ]
      .flat()
      .map((b) => b.id);
    expect(keys.sort()).toEqual([first.id, second.id, target.id].sort());
    expect(
      view.unavailable.has(south.id) && view.unavailable.has(north.id),
    ).toBe(true);
  }
});

it('does not infer false on a v4 copy, recovering only matched controls on direct reopen', () => {
  const raw = open();
  const saved = { version: 4, layout: structuredClone(raw) };
  const [target, first] = saved.layout.buttons;
  for (const b of saved.layout.buttons)
    delete b.nativeOrigin!.scriptRegularExpression;
  saved.layout.buttons.reverse();
  const previous = reload(saved);
  const original = JSON.stringify(saved);
  expect(
    resolveRecordingLayout(previous, [first.id]).unavailable.has(target.id),
  ).toBe(true);
  const restored = reload(reconcileNativeDraft(raw, saved));
  expect(JSON.stringify(saved)).toBe(original);
  expect(flags(restored)).toEqual(flags(raw));
  expect(
    resolveRecordingLayout(restored, [first.id]).unavailable.has(target.id),
  ).toBe(false);
  saved.layout.buttons[0].nativeOrigin!.scriptRegularExpression = false;
  saved.layout.buttons[0].id = 'different';
  const different = reload(reconcileNativeDraft(raw, saved));
  expect(
    resolveRecordingLayout(different, [first.id]).unavailable.has(target.id),
  ).toBe(true);
  const mixed = open('mixed-flags');
  for (const b of mixed.buttons)
    b.nativeOrigin!.scriptRegularExpression = false;
  expect(
    flags(
      reload(
        reconcileNativeDraft(open('mixed-flags'), {
          version: 4,
          layout: mixed,
        }),
      ),
    ),
  ).toEqual(flags(open('mixed-flags')));
});

it('leaves raw links and the four dependent state reads blocked after successful name reads', () => {
  const raw = open();
  const [target, first, second] = raw.buttons;
  raw.nativeDraft!.links.push({
    ref: 300,
    from: first.nativeOrigin!.ref,
    to: second.nativeOrigin!.ref,
    kind: 81,
    unresolved: false,
  });
  for (const doc of [raw, reload(createCodeWindowFilePayload(raw))]) {
    const view = resolveRecordingLayout(doc, [first.id]);
    expect(view.statuses.get(target.id)).toMatchObject({
      status: 'blocked',
      issue: { line: 4, identifier: 'northRun' },
    });
    expect(
      linkedStateReads(doc, view.statuses)
        .get(target.id)
        ?.map((r) => r.line),
    ).toEqual([4, 5, 7, 8]);
    for (const b of [target, first, second])
      expect(view.unavailable.has(b.id)).toBe(true);
  }
});

it.each([
  'missing',
  'true',
  'other',
  'link',
  'image',
  'state',
  'extra',
  'push',
])('cannot turn stored observations into additional behavior (%s)', (fault) => {
  const raw = open();
  const [target, first, , image, name, swatch] = raw.buttons;
  if (fault === 'missing') delete swatch.nativeOrigin!.scriptRegularExpression;
  if (fault === 'true') name.nativeOrigin!.scriptRegularExpression = true;
  if (fault === 'other') raw.nativeDraft!.omittedScriptFields.push('extra');
  if (fault === 'link') raw.nativeDraft!.omittedLinkFields.push('extra');
  if (fault === 'image') {
    image.nativeOrigin!.appearance!.fill = { r: 0, g: 1, b: 0, a: 1 };
    target.scriptSource = target.scriptSource!.replace(
      'COLOR #"gold"',
      'COLOR #"southLabel"',
    );
  }
  if (fault === 'state')
    target.scriptSource = target.scriptSource!.replaceAll(
      'BUTTON #"northRun"',
      'BUTTON #"northLabel"',
    );
  if (fault === 'extra') name.scriptSource += '\nRENAME "Altered"';
  if (fault === 'push') name.scriptSource = 'PUSH BUTTON DOWN "northRun"';
  const view = resolveRecordingLayout(raw, [first.id]);
  expect(view.unavailable.has(target.id)).toBe(true);
  expect(view.waiting.has(target.id)).toBe(false);
  expect(view.recordingRoutes).toBeUndefined();
});

it('does not recover a shortcut from an unmatched legacy button in a flagged archive', () => {
  const raw = open('mixed-flags');
  const saved = { version: 4, layout: structuredClone(raw) };
  const code = saved.layout.buttons[2];
  delete code.nativeOrigin!.scriptRegularExpression;
  code.id = 'reassigned-id';
  const reopened = reload(reconcileNativeDraft(raw, saved));
  const view = resolveRecordingLayout(reopened, []);
  expect(view.unavailable.has(code.id)).toBe(true);
  expect(reopened.buttons[2].nativeOrigin?.scriptRegularExpression).toBe(
    'unreadable',
  );
});

it('binds empty commands to the same shared start/stop and tracked label as absent commands', () => {
  const original = open('empty-push');
  const expected = open('push-switch');
  const project = (doc: typeof original) => {
    const view = resolveRecordingLayout(doc);
    const id = (key: string) =>
      doc.buttons.find((b) => b.nativeOrigin?.shortcut?.keys === key)!.id;
    expect(view.unavailable.size).toBe(0);
    expect(view.recordingRoutes?.size).toBe(3);
    expect(view.recordingRoutes?.get(id('u'))).toMatchObject({
      effect: 'activate',
      targetId: id('k'),
      additionalTargetIds: [id('l')],
    });
    expect(view.recordingRoutes?.get(id('g'))).toMatchObject({
      effect: 'deactivate',
      targetId: id('k'),
      additionalTargetIds: [id('l')],
    });
    expect(view.statuses.get(id('o'))).toMatchObject({
      status: 'resolved',
      effects: {
        activationRules: [
          { label: { name: 'Together' } },
          { label: { name: 'Begin / Finish' } },
        ],
      },
    });
    return doc.buttons.map((b) => b.nativeOrigin?.shortcut?.keys);
  };
  const before = JSON.stringify(original);
  const cold = reload(createCodeWindowFilePayload(original));
  expect(cold.buttons.filter((b) => b.scriptSource === '')).toHaveLength(3);
  expect(project(cold)).toEqual(project(expected));
  expect(JSON.stringify(original)).toEqual(before);
  for (const text of [' ', 'UNKNOWN', 'SHOW "value"']) {
    const changed = structuredClone(cold);
    changed.buttons.find((b) => b.scriptSource === '')!.scriptSource = text;
    expect(resolveRecordingLayout(changed).recordingRoutes?.size ?? 0).toBe(0);
  }
});

it('uses saved fills with dormant flags but never derives input or state from them', () => {
  const raw = open('empty-palette');
  const copy = reload(createCodeWindowFilePayload(raw));
  const [target, first, second] = copy.buttons;
  const gold = copy.buttons.find((b) => b.scriptIdentifier === 'gold')!;
  expect(gold.scriptSource).toBe('');
  expect(gold.nativeOrigin?.applyLabelBeforeDeactivations).toBe(false);
  expect(gold.nativeOrigin?.sourceTiming).toMatchObject({
    lagEnabled: false,
    lagReactive: true,
    lagSeconds: 1,
  });
  for (const layout of [raw, copy]) {
    const view = resolveRecordingLayout(layout, [first.id]);
    expect(view.statuses.get(target.id)).toMatchObject({
      status: 'resolved',
      effects: { rename: 'View North!', color: 'rgb(255, 204, 0)' },
    });
    expect(view.unavailable.has(gold.id)).toBe(true);
    expect(
      resolveRecordingLayout(layout, [second.id]).statuses.get(target.id),
    ).toMatchObject({
      status: 'resolved',
      effects: { rename: 'View South!', color: 'rgb(0, 51, 255)' },
    });
  }
  for (const timing of [
    { lagReactive: true },
    { lagEnabled: true },
    { customLeadEnabled: true },
  ]) {
    gold.nativeOrigin!.sourceTiming = timing;
    expect(
      resolveRecordingLayout(copy, [second.id]).unavailable.has(target.id),
    ).toBe(true);
  }
});

it.each([['push-group','1.0.1'], ['push-pair','2.0'], ['writer-choice','1.0.1']] as const)(
  'preserves the decoded version and recording program of %s across a legacy reopen',
  (name, version) => {
    const source = open('versioned-' + name);
    const plain = open(name);
    const saved = reload(createCodeWindowFilePayload(source));
    const draft = saved.nativeDraft!;
    expect(draft.archiveProfile?.documentVersion).toBe(version);
    expect(draft.omittedWindowFields).not.toContain('m_documentVersion');
    delete draft.archiveProfile!.documentVersion;
    draft.omittedWindowFields.push('m_documentVersion');
    const old = createCodeWindowFilePayload(saved);
    expect(reload(old).nativeDraft?.archiveProfile?.documentVersion).toBeUndefined();
    const reopened = reload(reconcileNativeDraft(source,old));
    expect(reopened.nativeDraft?.archiveProfile?.documentVersion).toBe(version);
    expect(reopened.nativeDraft?.omittedWindowFields).not.toContain('m_documentVersion');
    const projection = (layout:typeof source) => {
      const ids = layout.buttons.filter(b => ['hold','run','side'].includes(b.scriptIdentifier ?? '')).map(b => b.id);
      const {recordingRoutes,unavailable,statuses} = resolveRecordingLayout(layout,ids);
      return {recordingRoutes,unavailable,statuses};
    };
    const expected = projection(plain);
    if (name !== 'writer-choice') expect(expected.recordingRoutes?.size).toBeGreaterThan(0);
    else expect(expected.unavailable.size).toBe(0);
    expect(projection(source)).toEqual(expected);
    expect(projection(reopened)).toEqual(expected);
  },
);

it('rejects unknown fields, mixed literal modes, malformed versions and partial identity', () => {
  const invalid = open('versioned-push-clock');
  expect(invalid.nativeDraft?.archiveProfile?.documentVersion).toBeNull();
  expect(invalid.nativeDraft?.omittedWindowFields).toContain('m_documentVersion');
  expect(resolveRecordingLayout(invalid).recordingRoutes?.size ?? 0).toBe(0);
  for (const flag of [true,undefined,'unreadable'] as const) {
    const copy = open('versioned-push-group');
    copy.buttons[0].nativeOrigin!.scriptRegularExpression = flag;
    expect(resolveRecordingLayout(copy).recordingRoutes?.size ?? 0).toBe(0);
  }
  const copy = open('versioned-push-group');
  copy.nativeDraft!.omittedScriptFields.push('unread');
  expect(resolveRecordingLayout(copy).recordingRoutes?.size ?? 0).toBe(0);
});

it('resolves stored names and IDs separately through aliases without resolving duplicate names', () => {
  const doc = open('versioned-push-group');
  const [first,second,writer,other] = doc.buttons;
  first.name = 'X';
  second.name = 'Y';
  first.scriptIdentifier = 'Y';
  second.scriptIdentifier = 'X';
  doc.nativeDraft!.links = [{ ref: 7000, from:first.nativeOrigin!.ref,
    to:second.nativeOrigin!.ref, kind:8000, unresolved:false }];
  writer.scriptSource = '$var = BUTTON "X" STATE\nIF ($var=1, EXIT)\nIF (BUTTON #"X" STATE=0, EXIT)';
  const reads = () => linkedStateReads(doc, resolveRecordingLayout(doc).statuses)
    .get(writer.id)?.map(r=>r.targetId);
  expect(reads()).toEqual([first.id,second.id]);
  other.name = 'X';
  expect(reads()).toEqual([second.id]);
  other.scriptIdentifier = 'X';
  expect(reads()).toBeUndefined();
});

it.each(['Play', 'Stats'])('keeps literal aliases scoped to the complete %s archive', (name) => {
  const raw = open('versioned-' + name);
  const original = JSON.stringify(raw);
  const find = (key: string) => raw.buttons.find(b => b.scriptIdentifier === key)!;
  const reader = find(name === 'Play' ? 'score' : 'tagCount');
  const id = find(name === 'Play' ? 'player1' : 'result');
  const art = name === 'Play' ? find('art0') : undefined;
  for (const doc of [raw, reload(createCodeWindowFilePayload(raw))]) {
    const view = resolveRecordingLayout(doc);
    expect(view.unavailable.has(reader.id)).toBe(false);
    if (art) {
      expect(view.unavailable.has(art.id)).toBe(true);
      expect(view.statuses.get(art.id)?.status).toBe('resolved');
    }
  }
  for (const fault of ['omitted', 'other', 'frame', 'missing', 'regex', 'link', 'duplicate']) {
    const copy = structuredClone(raw);
    const target = copy.buttons.find(b => b.id === id.id)!;
    const draft = copy.nativeDraft!;
    if (fault === 'omitted') draft.omittedWindowFields.push('unknown');
    if (fault === 'other') draft.omittedScriptFields.push('unknown');
    if (fault === 'frame') draft.omittedButtonFields.push('unknown');
    if (fault === 'missing') delete target.nativeOrigin!.scriptRegularExpression;
    if (fault === 'regex') target.nativeOrigin!.scriptRegularExpression = true;
    if (fault === 'link') draft.links.push({
      ref: 903, kind: 1, from: target.nativeOrigin!.ref,
      to: reader.nativeOrigin!.ref, unresolved: false,
    });
    if (fault === 'duplicate') copy.buttons.find(b => b.id !== target.id && b.id !== reader.id)!
      .scriptIdentifier = target.scriptIdentifier;
    const view = resolveRecordingLayout(copy);
    expect(view.unavailable.has(reader.id), fault).toBe(true);
    if (art) {
      expect(view.unavailable.has(art.id), fault).toBe(true);
      if (fault !== 'link' && fault !== 'duplicate') {
        const status = view.statuses.get(art.id);
        expect(status?.status === 'resolved' ? status.effects.presentation : undefined, fault)
          .toBeUndefined();
      }
    }
  }
  expect(JSON.stringify(raw)).toBe(original);
});
