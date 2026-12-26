import { describe, expect, it, vi } from 'vitest';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';
import {
  createCodeWindowFilePayload,
  isCodeWindowFilePayload,
  loadRuntimeCodeWindowFile,
  saveRuntimeCodeWindowFile,
} from './codeWindowRuntimeFileGateway';

const button: CodeWindowButton = {
  id: 'scrum',
  name: 'Scrum',
  type: 'action',
  x: 10,
  y: 10,
  width: 100,
  height: 40,
  leadTimeSeconds: 1,
  lagTimeSeconds: 2,
};

const layout = (...buttons: CodeWindowButton[]): CodeWindowLayout => ({
  id: 'set-piece',
  name: 'Set piece',
  canvasWidth: 800,
  canvasHeight: 600,
  buttons,
});

describe('Code Window file capability version', () => {
  it('keeps manual timing and ordinary labels shareable with version 1', () => {
    expect(createCodeWindowFilePayload(layout())).toMatchObject({ version: 1 });
    const original = layout(button, {
      ...button,
      id: 'result',
      type: 'label',
      labelValue: 'Won',
    });
    expect(createCodeWindowFilePayload(original)).toEqual({
      version: 1,
      layout: original,
    });
  });

  it('keeps report layout and predicates together without embedding match data', () => {
    const card = {
      id: 'rate',
      title: 'セットプレー',
      width: 2 as const,
      definition: {
        row: '再利用',
        population: 'row' as const,
        eligible: [],
        success: [{ group: '結果', name: '成功' }],
      },
    };
    const doc = createCodeWindowFilePayload({
      ...layout(button),
      report: { cards: [card] },
    });
    expect(doc.version).toBe(5);
    expect(isCodeWindowFilePayload(JSON.parse(JSON.stringify(doc)))).toBe(true);
    expect(isCodeWindowFilePayload({ ...doc, version: 1 })).toBe(false);
    for (const cards of [
      [card, card],
      [{ ...card, width: 3 }],
      [{ ...card, sceneIDs: ['one'] }],
      [{ ...card, definition: { ...card.definition, videoPath: 'sample' } }],
    ]) {
      expect(
        isCodeWindowFilePayload({
          ...doc,
          layout: { ...doc.layout, report: { cards } },
        }),
      ).toBe(false);
    }
  });

  it('marks either recording or label behavior that an old app would ignore', () => {
    for (const configured of [
      { ...button, recordingMode: 'single-click', extendOnRepeat: true },
      {
        ...button,
        id: 'result',
        type: 'label',
        labelValue: 'Won',
        labelTargetMode: 'linked',
      },
    ] satisfies CodeWindowButton[]) {
      const file = createCodeWindowFilePayload(layout(configured));
      expect(file.version).toBe(2);
      const serialized: unknown = JSON.parse(JSON.stringify(file));
      expect(isCodeWindowFilePayload(serialized)).toBe(true);
      expect(serialized).toEqual(file);
    }
  });

  it('opens either supported version but does not accept a future envelope', () => {
    for (const version of [1, 2]) {
      expect(isCodeWindowFilePayload({ version, layout: layout(button) })).toBe(
        true,
      );
    }
    expect(
      isCodeWindowFilePayload({ version: 4, layout: layout(button) }),
    ).toBe(false);
  });
});

describe('script-aware storage', () => {
  const scripted = {
    ...button,
    scriptIdentifier: '  相手  ',
    scriptSource: '\r\n  SHOW "帝京"\r\n',
  };
  it('round trips exact ID, source and stable identity through JSON', () => {
    const file = createCodeWindowFilePayload(layout(scripted));
    const serialized: unknown = JSON.parse(JSON.stringify(file));
    expect(file.version).toBe(3);
    expect(isCodeWindowFilePayload(serialized)).toBe(true);
    expect(serialized).toEqual({ version: 3, layout: layout(scripted) });
    expect(
      createCodeWindowFilePayload(layout({ ...button, scriptIdentifier: '' })),
    ).toEqual({ version: 1, layout: layout(button) });
    expect(
      createCodeWindowFilePayload(layout({ ...button, scriptSource: ' ' }))
        .version,
    ).toBe(3);
  });
  it('rejects legacy metadata and malformed v3 fields instead of dropping a script', () => {
    for (const version of [1, 2]) {
      expect(
        isCodeWindowFilePayload({ version, layout: layout(scripted) }),
      ).toBe(false);
      expect(
        isCodeWindowFilePayload({
          version,
          layout: {
            ...layout(button),
            buttons: [{ ...button, scriptSource: null }],
          },
        }),
      ).toBe(false);
    }
    for (const bad of [
      { ...scripted, scriptIdentifier: 4 },
      { ...scripted, scriptSource: '' },
      { ...scripted, id: '' },
      null,
    ]) {
      expect(
        isCodeWindowFilePayload({
          version: 3,
          layout: { ...layout(button), buttons: [bad] },
        }),
      ).toBe(false);
    }
    expect(
      isCodeWindowFilePayload({
        version: 3,
        layout: layout(scripted, scripted),
      }),
    ).toBe(false);
  });
});

it('saves and reopens the v3 document through the runtime gateway', async () => {
  let stored: unknown;
  const filePath = '/synthetic/Example.stcw';
  const saveFile = vi.fn(async (value: unknown) => {
    stored = JSON.parse(JSON.stringify(value));
    return filePath;
  });
  vi.stubGlobal('window', {
    electronAPI: {
      codeWindow: {
        saveFile,
        loadFile: async () => ({ codeWindow: stored, filePath }),
      },
    },
  });
  try {
    const original = layout({
      ...button,
      scriptIdentifier: ' A ',
      scriptSource: '  SHOW "日本"\r\n',
    });
    expect(await saveRuntimeCodeWindowFile(original, filePath)).toBe(filePath);
    expect(stored).toMatchObject({ version: 3 });
    expect(await loadRuntimeCodeWindowFile(filePath)).toEqual({
      layout: original,
      filePath,
    });
    stored = { version: 1, layout: original };
    expect(await loadRuntimeCodeWindowFile(filePath)).toBeNull();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('reserves v9 for explicit prompts on local recording buttons', () => {
  for (const notePrompt of ['activation','deactivation'] as const) {
    const doc=createCodeWindowFilePayload(layout({...button,notePrompt}));
    expect(doc.version).toBe(9);
    expect(isCodeWindowFilePayload(JSON.parse(JSON.stringify(doc)))).toBe(true);
    expect(isCodeWindowFilePayload({...doc,version:1})).toBe(false);
    expect(isCodeWindowFilePayload({...doc,layout:layout({...button,type:'label',notePrompt})})).toBe(false);
    expect(isCodeWindowFilePayload({...doc,layout:layout(button)})).toBe(false);
    expect(isCodeWindowFilePayload({...doc,layout:{...doc.layout,buttons:[{...button,notePrompt:1}]}})).toBe(false);
  }
});

it('requires an explicit v10 transaction for ordered labels and preserves old note versions', () => {
  const common = {x:0,y:1,width:40,height:25};
  const target = {...common, id:'l', type:'label' as const,name:'To',labelValue:'Guest',scriptSource:'RENAME #"dest"'};
  const code = {...common,id:'s',type:'action' as const,name:'New',scriptIdentifier:'dest',notePrompt:'activation' as const};
  const edge = { id:'leg',fromButtonId:'s',toButtonId:'l', type:'label-before' as const };
  const layout = {id:'f',name:'Demo',canvasWidth:640,canvasHeight:360,buttons:[code,target],buttonLinks:[edge]};
  const doc = createCodeWindowFilePayload(layout);
  expect(doc.version).toBe(10);
  expect(isCodeWindowFilePayload(JSON.parse(JSON.stringify(doc)))).toBe(true);
  expect(isCodeWindowFilePayload({...doc,version:9})).toBe(false);
  expect(createCodeWindowFilePayload({...layout,buttonLinks:[]}).version).toBe(9);
  for (const bad of [
    {...layout,buttonLinks:[]},
    {...layout,buttonLinks:[{...edge,fromButtonId:'l',toButtonId:'s'}]},
    {...layout,buttonLinks:[edge,{...edge,id:'duplicate'}]},
    {...layout,buttons:[code,{...target,scriptSource:'RENAME #"unbound"'}]},
    {...layout,buttons:[code,{...target,labelValue:1}]},
    {...layout,buttons:[{...code,recordingMode:'single-click',lagTimeSeconds:0},target]},
    {...layout,buttons:[{...code,recordingMode:'single-click'},target]},
    {...layout,buttons:[{...code,recordingMode:'other'},target]},
    {...layout,buttons:[{...code,leadTimeSeconds:-1},target]},
    {...layout,buttons:[code,target,{...code,id:'p',recordingMode:'single-click'}],
      buttonLinks:[edge,{id:'pair',type:'exclusive',fromButtonId:'p',toButtonId:'s'}]},
  ]) expect(isCodeWindowFilePayload({...doc,layout:bad})).toBe(false);
});
