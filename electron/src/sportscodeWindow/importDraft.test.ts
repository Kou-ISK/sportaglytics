import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { importSportscodeDraft, loadWorkingDraft } from './importDraft';

const recheckWorkingDraft = async (
  ...args: Parameters<typeof loadWorkingDraft>
) => (await loadWorkingDraft(...args))?.verifiedFamily ?? null;

const mocks = vi.hoisted(() => ({
  read: vi.fn(),
  userData: vi.fn(),
  packaged: false,
  message: vi.fn(),
}));
vi.mock('electron', () => ({
  app: {
    getPath: mocks.userData,
    get isPackaged() {
      return mocks.packaged;
    },
  },
  dialog: { showMessageBox: mocks.message },
}));
vi.mock('./readInspection', () => ({ readNativeDraft: mocks.read }));
vi.mock('./workerPath', () => ({
  getInspectionWorkerPath: () => '/worker.js',
}));
const parent = { isDestroyed: () => false } as Electron.BrowserWindow;
let home: string, source: string;
const draft = { version: 4, layout: { name: 'Synthetic' } };
beforeEach(async () => {
  vi.resetAllMocks();
  home = await fs.mkdtemp(join(tmpdir(), 'native-working-'));
  source = join(home, 'Original.CWcode2SC');
  await fs.writeFile(source, 'original');
  mocks.userData.mockReturnValue(join(home, 'Profile'));
  mocks.read.mockImplementation(async (path: string) => ({
    result: draft,
    digest: createHash('sha256')
      .update(await fs.readFile(path))
      .digest('hex'),
  }));
});
afterEach(async () => {
  await fs.rm(home, { recursive: true, force: true });
});

it('reopens saved work from its original, including a second simultaneous open', async () => {
  const [first, second] = await Promise.all([
    importSportscodeDraft(parent, source),
    importSportscodeDraft(parent, source),
  ]);
  expect(first?.codeWindow).toEqual(draft);
  expect(second).toEqual(first);
  const edited = { ...draft, layout: { name: 'Saved edit' } };
  await fs.writeFile(first!.filePath, JSON.stringify(edited));
  expect((await importSportscodeDraft(parent, source))?.codeWindow).toEqual(
    edited,
  );
  expect(await fs.readdir(home)).toEqual(['Original.CWcode2SC', 'Profile']);
  expect(await fs.readFile(source, 'utf8')).toBe('original');
  expect(mocks.message).not.toHaveBeenCalled();
});

it('isolates distinct paths and revisions and preserves older saved work', async () => {
  const first = await importSportscodeDraft(parent, source);
  const other = join(home, 'sub', 'Original.CWcode2SC');
  await fs.mkdir(join(home, 'sub'));
  await fs.copyFile(source, other);
  expect((await importSportscodeDraft(parent, other))?.filePath).not.toBe(
    first!.filePath,
  );
  await fs.writeFile(source, 'updated original');
  expect((await importSportscodeDraft(parent, source))?.filePath).not.toBe(
    first!.filePath,
  );
  expect(JSON.parse(await fs.readFile(first!.filePath, 'utf8'))).toEqual(draft);
});

it('preserves damaged work and reports an error without leaking contents', async () => {
  const first = await importSportscodeDraft(parent, source);
  await fs.writeFile(first!.filePath, 'incomplete');
  expect(await importSportscodeDraft(parent, source)).toBeNull();
  expect(await fs.readFile(first!.filePath, 'utf8')).toBe('incomplete');
  mocks.read.mockRejectedValueOnce(new Error('private path'));
  expect(await importSportscodeDraft(parent, source)).toBeNull();
  expect(JSON.stringify(mocks.message.mock.calls)).not.toContain(
    'private path',
  );
  expect(await fs.readFile(source, 'utf8')).toBe('original');
});

it('rejects a stale save from the other package window and retains the newer edit', async () => {
  const { saveCodeWindowRevision } = await import('./workingRevision');
  const second = { isDestroyed: () => false } as Electron.BrowserWindow;
  const first = await importSportscodeDraft(parent, source);
  await importSportscodeDraft(second, source);
  const file = first!.filePath;
  expect(await saveCodeWindowRevision(parent, file, '{"edit":1}')).toBe(true);
  await importSportscodeDraft(second, source, file); // duplicate OS delivery, editor still holds its earlier view
  expect(await saveCodeWindowRevision(second, file, '{"stale":2}')).toBe(false);
  expect(await fs.readFile(file, 'utf8')).toBe('{"edit":1}');
});

it('rebuilds the profile in memory without replacing a legacy edit and stops if the raw edges have changed', async () => {
  const { makeNativeDraft } = await import('./nativeDraft');
  const raw = Buffer.from(
    await fs.readFile(join(__dirname, 'archive-profile.synthetic.b64'), 'utf8'),
    'base64',
  );
  await fs.writeFile(source, raw);
  const parsed = makeNativeDraft(raw, 'Original');
  mocks.read.mockResolvedValue({
    result: parsed,
    digest: createHash('sha256').update(raw).digest('hex'),
  });
  const first = await importSportscodeDraft(parent, source);
  const file = first!.filePath;
  const saved = structuredClone(parsed);
  saved.layout.buttons[1].name = 'Kept edit';
  saved.layout.buttons.reverse();
  const stored = saved.layout.nativeDraft!;
  delete stored.archiveProfile;
  const reopen = async () => {
    const content = JSON.stringify(saved);
    await fs.writeFile(file, content);
    const current = await importSportscodeDraft(parent, source);
    expect(await fs.readFile(file, 'utf8')).toBe(content);
    expect(await fs.readFile(source)).toEqual(raw);
    return current?.codeWindow;
  };
  expect(await reopen()).toMatchObject({
    layout: {
      buttons: expect.arrayContaining([
        expect.objectContaining({ name: 'Kept edit' }),
      ]),
      nativeDraft: {
        archiveProfile: parsed.layout.nativeDraft!.archiveProfile,
      },
    },
  });
  stored.archiveProfile = {
    ...parsed.layout.nativeDraft!.archiveProfile!,
    outerVersion: 42,
  };
  expect(await reopen()).toMatchObject({
    layout: { nativeDraft: { archiveProfile: { outerVersion: 100000 } } },
  });
  expect(
    await loadWorkingDraft(parent, file, JSON.stringify(saved)),
  ).toMatchObject({
    verifiedFamily: false,
    codeWindow: {
      layout: { nativeDraft: { archiveProfile: { outerVersion: 100000 } } },
    },
  });
  const edge = stored.links[0];
  for (const change of [
    { kind: 0 },
    { from: edge.to, to: edge.from },
    { unresolved: true },
    { ref: 777 },
  ]) {
    stored.links[0] = { ...edge, ...change };
    expect(await reopen()).toBeUndefined();
  }
  stored.links[0] = edge;
  const endpoint = saved.layout.buttons.find(
    (b) => b.nativeOrigin?.ref === edge.from,
  )!;
  endpoint.id = 'legacy-key';
  expect(await reopen()).toBeDefined();
  endpoint.nativeOrigin!.kind = 0;
  endpoint.nativeOrigin!.role = 'code';
  expect(await reopen()).toBeUndefined();
  endpoint.nativeOrigin!.kind = 1;
  endpoint.nativeOrigin!.role = 'label';
  endpoint.nativeOrigin!.applyLabelBeforeDeactivations = true;
  expect(await reopen()).toBeUndefined();
  endpoint.nativeOrigin!.applyLabelBeforeDeactivations = false;
  stored.links.shift();
  expect(await reopen()).toBeUndefined();
  expect(mocks.message).toHaveBeenCalledTimes(7);
  expect(mocks.message.mock.lastCall?.[1].detail).toContain(
    'リンク情報が一致しません',
  );
});

it.each([
  ['zero-lead', 0],
  ['window-lead', 0.75],
  ['unread-lead', undefined],
  ['dormant-lag', undefined],
] as const)(
  're-reads the window lead only from the original of %s',
  async (name, seconds) => {
    const { makeNativeDraft } = await import('./nativeDraft');
    const bytes = Buffer.from(
      await fs.readFile(join(__dirname, name + '.synthetic.b64'), 'utf8'),
      'base64',
    );
    await fs.writeFile(source, bytes);
    const result = makeNativeDraft(bytes, 'Original');
    mocks.read.mockResolvedValue({
      result,
      digest: createHash('sha256').update(bytes).digest('hex'),
    });
    const first = await importSportscodeDraft(parent, source);
    const copy = structuredClone(result);
    const draft = copy.layout.nativeDraft!;
    copy.layout.buttons[0].name = 'Edited';
    draft.omittedWindowFields = ['unknown', 'm_defaultLeadTime'];
    for (const stale of [undefined, 99]) {
      draft.defaultLeadSeconds = stale;
      const originalCopy = JSON.stringify(copy);
      await fs.writeFile(first!.filePath, originalCopy);
      const reloaded = await importSportscodeDraft(parent, source);
      const parsed = JSON.parse(JSON.stringify(reloaded!.codeWindow));
      expect(parsed.layout.buttons[0].name).toBe('Edited');
      expect(parsed.layout.nativeDraft.defaultLeadSeconds).toBe(seconds);
      expect(parsed.layout.nativeDraft.omittedWindowFields).toContain(
        'unknown',
      );
      expect(
        parsed.layout.nativeDraft.omittedWindowFields.includes(
          'm_defaultLeadTime',
        ),
      ).toBe(seconds === undefined);
      expect(await fs.readFile(first!.filePath, 'utf8')).toBe(originalCopy);
      expect(await fs.readFile(source)).toEqual(bytes);
    }
  },
);

it.each([
  ['join-row', true, true, 0.625],
  ['separate-row', false, false, 0.625],
  ['unknown-settings', undefined, 'unreadable', undefined],
  ['zero-lead', undefined, undefined, undefined],
] as const)(
  'reconciles only typed inner window declarations on %s',
  async (name, merge, lock, opacity) => {
    const { makeNativeDraft } = await import('./nativeDraft');
    const bytes = Buffer.from(
      await fs.readFile(join(__dirname, name + '.synthetic.b64'), 'utf8'),
      'base64',
    );
    await fs.writeFile(source, bytes);
    const result = makeNativeDraft(bytes, 'Test');
    mocks.read.mockResolvedValue({
      result,
      digest: createHash('sha256').update(bytes).digest('hex'),
    });
    const first = await importSportscodeDraft(parent, source);
    const copy = structuredClone(result);
    const draft = copy.layout.nativeDraft!;
    expect(draft.mergeInstancesDuringCoding).toBe(merge);
    expect(draft.isReadOnly).toBe(lock);
    expect(draft.windowOpacityRaw).toBe(opacity);
    const checkDisplay = (d: typeof draft) => {
      expect(d.linkVisibilityModeRaw).toBe(
        merge === undefined ? undefined : Number(merge),
      );
      expect(d.backgroundImageFillTypeRaw).toBe(
        merge === undefined ? undefined : merge ? 3 : 1,
      );
      expect(d.showIPadGuidesRaw).toBe(merge);
      for (const field of [
        'm_linkVisibilityMode',
        'm_backgroundImageFillType',
        'm_showIPadGuides',
      ])
        expect(d.omittedWindowFields.includes(field)).toBe(
          name !== 'zero-lead',
        );
    };
    checkDisplay(draft);
    draft.linkVisibilityModeRaw = 13;
    draft.backgroundImageFillTypeRaw = 99;
    draft.showIPadGuidesRaw = !merge;
    const unreadable = ['m_isReadOnly', 'm_mergeInstancesDuringCoding'];
    expect(
      draft.omittedWindowFields
        .filter((field) => unreadable.includes(field))
        .sort(),
    ).toEqual(name === 'unknown-settings' ? unreadable : []);
    draft.omittedWindowFields = [...unreadable, 'unrelated'];
    draft.mergeInstancesDuringCoding = !merge;
    draft.isReadOnly = !lock;
    draft.windowOpacityRaw = 77;
    const stored = JSON.stringify(copy);
    await fs.writeFile(first!.filePath, stored);
    const reopened = await importSportscodeDraft(parent, source);
    const parsed = JSON.parse(JSON.stringify(reopened!.codeWindow)).layout
      .nativeDraft;
    expect(parsed.mergeInstancesDuringCoding).toBe(merge);
    expect(parsed.isReadOnly).toBe(lock);
    expect(parsed.windowOpacityRaw).toBe(opacity);
    checkDisplay(parsed);
    expect(parsed.omittedWindowFields).toContain('unrelated');
    for (const field of unreadable)
      expect(parsed.omittedWindowFields.includes(field)).toBe(
        merge === undefined,
      );
    expect(await fs.readFile(first!.filePath, 'utf8')).toBe(stored);
    expect(await fs.readFile(source)).toEqual(bytes);
  },
);

it.each([true, false])(
  'requires original validation in normal and packaged opens (packaged=%s)',
  async (packaged) => {
    mocks.packaged = packaged;
    const result = {
      version: 4,
      layout: {
        ...draft.layout,
        buttons: [{ id: 'one', name: 'One' }],
        nativeDraft: { links: [{ ref: 2 }] },
      },
    };
    const digest = createHash('sha256').update('original').digest('hex');
    mocks.read.mockResolvedValue({ result, digest, verifiedFamily: true });
    const first = await importSportscodeDraft(parent, source);
    expect(first?.verifiedFamily).toBe(true);
    const file = first!.filePath;
    const text = await fs.readFile(file, 'utf8');
    expect(text).not.toContain('verifiedFamily');
    expect(text).not.toContain(source);
    const renamed = text.replace('One', 'Changed');
    await fs.writeFile(file, renamed);
    expect(await recheckWorkingDraft(parent, file, renamed)).toBe(true);
    expect((await importSportscodeDraft(parent, source))?.verifiedFamily).toBe(
      true,
    );
    const card = { id:'rate', title:'Rate', width:1, definition:{
      row:'',rowButtonId:'one',population:'row',eligible:[],success:[],
    }};
    const layout = {...JSON.parse(renamed).layout, report:{cards:[card]}};
    const document = (version:number, data = layout) => JSON.stringify({version,layout:data});
    expect(await recheckWorkingDraft(parent,file,document(14))).toBe(true);
    expect(await recheckWorkingDraft(parent,file,document(5))).toBe(false);
    expect(await recheckWorkingDraft(parent,file,document(14,{
      ...layout,nativeDraft:{links:[]},
    }))).toBe(false);
    const literal = {...layout,report:{cards:[{...card,definition:{
      ...card.definition,row:'One',rowButtonId:undefined,
    }}]}};
    expect(await recheckWorkingDraft(parent,file,document(5,literal))).toBe(true);
    expect(await recheckWorkingDraft(parent,file,document(14,literal))).toBe(false);
    layout.report.cards[0].scriptSource = 'PUSH BUTTON';
    expect(await recheckWorkingDraft(parent,file,document(14))).toBe(false);
    const detached = join(home, 'CodeWindow.stcw');
    await fs.writeFile(detached, renamed);
    expect(await recheckWorkingDraft(parent, detached, renamed)).toBe(false);
    for (const changed of [
      renamed.replace('"one"', '"other"'),
      renamed.replace('"ref": 2', '"ref": 7'),
      renamed.replace('"version": 4', '"version": 5'),
    ]) {
      expect(await recheckWorkingDraft(parent, file, changed)).toBe(false);
    }
    mocks.read.mockResolvedValueOnce({ result, digest, verifiedFamily: false });
    expect(await recheckWorkingDraft(parent, file, renamed)).toBe(false);
    mocks.read.mockResolvedValueOnce({
      result,
      digest: 'f'.repeat(64),
      verifiedFamily: true,
    });
    expect(await recheckWorkingDraft(parent, file, renamed)).toBe(false);
    await fs.rename(source, source + '.moved');
    expect(await recheckWorkingDraft(parent, file, renamed)).toBe(false);
    expect(await fs.readFile(file, 'utf8')).toEqual(renamed);
    mocks.packaged = false;
  },
);
it('never accepts a receipt pointing to a different source or self-declared JSON', async () => {
  const result = { version: 4, layout: { ...draft.layout, buttons: [] } };
  const digest = createHash('sha256').update('original').digest('hex');
  mocks.read.mockResolvedValue({ result, digest, verifiedFamily: true });
  const first = await importSportscodeDraft(parent, source);
  const file = first!.filePath;
  const dir = join(mocks.userData(), 'native-code-window-origins');
  const [ref] = await fs.readdir(dir);
  await fs.writeFile(join(dir, ref), join(home, 'Other.CWcode2SC'));
  await fs.copyFile(source, join(home, 'Other.CWcode2SC'));
  mocks.read.mockClear();
  expect(
    await recheckWorkingDraft(
      parent,
      file,
      JSON.stringify({ ...result, verifiedFamily: true }),
    ),
  ).toBe(false);
  expect(mocks.read).not.toHaveBeenCalled();
  expect(await fs.readFile(source, 'utf8')).toBe('original');
});

it('keeps the stale-save guard when an occupied additional window is selected again', async () => {
  const { saveCodeWindowRevision } = await import('./workingRevision');
  const other = { isDestroyed: () => false } as Electron.BrowserWindow;
  const result = { version: 4, layout: { ...draft.layout, buttons: [] } };
  const digest = createHash('sha256').update('original').digest('hex');
  mocks.read.mockResolvedValue({ result, digest, verifiedFamily: true });
  const first = await importSportscodeDraft(parent, source);
  const file = first!.filePath;
  await importSportscodeDraft(other, source);
  const saved = JSON.stringify({
    ...result,
    layout: { ...result.layout, name: 'Latest' },
  });
  expect(await saveCodeWindowRevision(other, file, saved)).toBe(true);
  const active = [join(home, 'Other.stcw'), file];
  await importSportscodeDraft(parent, source, active);
  expect(await recheckWorkingDraft(parent, file, saved, active)).toBe(true);
  expect(await saveCodeWindowRevision(parent, file, '{}')).toBe(false);
  expect(await fs.readFile(file, 'utf8')).toBe(saved);
});

it('blocks missing, malformed or contradictory managed links and never overwrites edits', async () => {
  const { makeNativeDraft } = await import('./nativeDraft');
  const raw = Buffer.from(
    await fs.readFile(join(__dirname, 'archive-profile.synthetic.b64'), 'utf8'),
    'base64',
  );
  await fs.writeFile(source, raw);
  const result = makeNativeDraft(raw, 'Original');
  const digest = createHash('sha256').update(raw).digest('hex');
  mocks.read.mockResolvedValue({ result, digest, verifiedFamily: true });
  const first = await importSportscodeDraft(parent, source);
  const file = first!.filePath;
  const text = await fs.readFile(file, 'utf8');
  const native = result.layout.nativeDraft!;
  for (const offline of [false, true]) {
    if (offline) await fs.rename(source, source + '.offline');
    for (const broken of [
      '{',
      '{}',
      ...[
        undefined,
        {},
        { ...native, links: [] },
        { ...native, links: null },
        { ...native, links: native.links.slice(1) },
        {
          ...native,
          links: native.links.map((l) => ({ ...l, from: l.to, to: l.from })),
        },
      ].map((nativeDraft) =>
        JSON.stringify({
          ...result,
          layout: { ...result.layout, nativeDraft },
        }),
      ),
    ]) {
      await fs.writeFile(file, broken);
      expect(await recheckWorkingDraft(parent, file, broken)).toBeNull();
      expect(mocks.message.mock.lastCall?.[1].detail).toContain('誤記録を防ぐ');
      expect(await fs.readFile(file, 'utf8')).toBe(broken);
    }
    await fs.writeFile(file, text);
    expect(await recheckWorkingDraft(parent, file, text)).toBe(!offline);
  }
  await fs.rename(source + '.offline', source);
  expect(await recheckWorkingDraft(parent, file, text)).toBe(true);
  expect(await fs.readFile(source)).toEqual(raw);
});

it('attests display-only chart edits against the original, never the view or receipt alone', async () => {
  const chart = {
    id: 'out',
    name: 'Distribution',
    type: 'native',
    scriptSource:
      '$n=COUNT INSTANCES WHERE ROW="Row"\nCHART($n,"Total",COLOR(1,2,3))',
    nativeOrigin: {
      kind: 4,
      ref: 12,
      role: 'unsupported',
      scriptRegularExpression: false,
      chartRaw: { type: 5 },
    },
  };
  const code = {
    id: 'in',
    name: 'Row',
    type: 'native',
    nativeOrigin: { kind: 0, ref: 11, role: 'code' },
  };
  const result = {
    version: 4,
    layout: {
      ...draft.layout,
      buttons: [code, chart],
      nativeDraft: { links: [{ ref: 2 }] },
    },
  };
  const digest = createHash('sha256').update('original').digest('hex');
  mocks.read.mockResolvedValue({ result, digest, verifiedFamily: true });
  const file = (await importSportscodeDraft(parent, source))!.filePath;
  const graph = {
    ...chart,
    reportChartView: { style: 'stackedBar', labels: 'share', xAxis: 'Period' },
  };
  const doc = (version: number, override: unknown, first: unknown = code) =>
    JSON.stringify({
      version,
      layout: { ...result.layout, buttons: [first, override] },
    });
  for (const contents of [
    doc(4, { ...chart, reportChartView: { style: 'pie', labels: 'value' } }),
    doc(8, graph),
    doc(8, {
      ...chart,
      reportChartView: {
        style: 'heatMap',
        labels: 'both',
        xAxis: 'X',
        yAxis: 'Y',
      },
    }),
    doc(11, graph, {
      ...code,
      workingShortcut: { key: 'Shift+A', show: true },
    }),
  ]) {
    await fs.writeFile(file, contents);
    expect(await recheckWorkingDraft(parent, file, contents)).toBe(true);
    expect((await importSportscodeDraft(parent, source))?.verifiedFamily).toBe(
      true,
    );
  }
  for (const invalid of [
    doc(8, chart),
    doc(4, graph),
    doc(11, graph),
    doc(8, graph, { ...code, workingShortcut: { key: 'Shift+A', show: true } }),
    doc(8, {
      ...graph,
      reportChartView: { ...graph.reportChartView, mode: 'execute' },
    }),
    doc(8, { ...graph, scriptSource: 'SHOW 1' }),
    doc(8, {
      ...graph,
      nativeOrigin: { ...chart.nativeOrigin, chartRaw: { type: 3 } },
    }),
    doc(8, { ...graph, nativeOrigin: { ...chart.nativeOrigin, role: 'code' } }),
  ])
    expect(await recheckWorkingDraft(parent, file, invalid)).toBe(false);
  mocks.read.mockRejectedValueOnce(new Error('offline'));
  expect(await recheckWorkingDraft(parent, file, doc(8, graph))).not.toBe(true);
});

it('rechecks the full archived graph across managed edits, never using a local endpoint as proof', async () => {
  const button = (id:string) => ({id,name:id,x:0,y:0,width:60,height:32,team:'shared'});
  const layout = {id:'test', name:'Example', canvasWidth:200,canvasHeight:80,
    buttons:['left','right'].map((id,ref)=>({...button(id),type:'native',nativeOrigin:{role:'code',kind:0,ref}})),
    nativeDraft:{isReadOnly:false,links:[{ref:2,from:0,to:1,kind:0,unresolved:false}]}};
  const digest = createHash('sha256').update('original').digest('hex');
  mocks.read.mockResolvedValue({result:{version:4,layout}, digest, verifiedFamily:true});
  const file=(await importSportscodeDraft(parent,source))!.filePath;
  const controls = ['local','other'].map(id=>({...button(id),type:'action'}));
  const link = {id:'local-link',type:'start',fromButtonId:'local',toButtonId:'other'};
  const saved = {...layout,canvasHeight:144,workingCanvasBaseHeight:80,
    buttons:[...layout.buttons,...controls],buttonLinks:[link]};
  const doc=(version:number,patch:object={})=>JSON.stringify({version,layout:{...saved,...patch}});
  const text=doc(7);
  await fs.writeFile(file,text);
  expect(await recheckWorkingDraft(parent,file,text)).toBe(true);
  expect((await importSportscodeDraft(parent,source))?.verifiedFamily).toBe(true);
  const change={ref:2,from:0,to:1,kind:0,effect:'disabled'};
  const modified=doc(12,{workingLinks:[change]});
  await fs.writeFile(file,modified);
  expect(await recheckWorkingDraft(parent,file,modified)).toBe(true);
  expect((await importSportscodeDraft(parent,source))?.verifiedFamily).toBe(true);
  expect(await fs.readFile(file,'utf8')).toBe(modified);
  for(const invalid of [
    doc(12),doc(7,{workingLinks:[change]}),
    doc(12,{workingLinks:[change,change]}),
    doc(12,{workingLinks:[{...change,from:1,to:0}]}),
    doc(12,{workingLinks:[{...change,effect:'unsupported'}]}),
    doc(12,{workingLinks:[change],buttonLinks:[{...link,toButtonId:'left'}]}),
    doc(12,{workingLinks:[change],nativeDraft:{...layout.nativeDraft,links:[]}}),
  ])expect(await recheckWorkingDraft(parent,file,invalid)).not.toBe(true);
  expect(await recheckWorkingDraft(parent,file,doc(4))).toBe(false);
  for(const patch of [
    {workingCanvasBaseHeight:undefined},{workingCanvasBaseHeight:79},
    {buttonLinks:[{...link,toButtonId:'left'}]},
    {buttons:saved.buttons.slice(1)}, {nativeDraft:{links:[]}},
  ]) expect(await recheckWorkingDraft(parent,file,doc(7,patch))).not.toBe(true);
  expect(await fs.readFile(source,'utf8')).toBe('original');
});
