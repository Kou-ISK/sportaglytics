// @vitest-environment jsdom
import scrum from '../../../../../shared/codeWindowReport/templates/scrum.stcw?raw';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useRuntimeCodeWindowDocument } from './useRuntimeCodeWindowDocument';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup() {
  const first = '/one.stcw';
  const layout = {
    id: 'shared',
    name: 'Saved',
    buttons: [],
    canvasWidth: 420,
    canvasHeight: 320,
  };
  const response = (filePath: string) => ({
    codeWindow: { version: 1, layout },
    filePath,
  });
  const openWindow = vi.fn();
  const warn = vi.fn();
  let announced: string | null = first;
  let menu: () => void = () => {};
  let external: (value: string) => void = () => {};
  const loadFile = vi.fn(async (path?: string) => response(path ?? first));
  vi.stubGlobal('electronAPI', {
    codingPanelWindow: { openWindow },
    onOpenCodeWindowFile: (cb: typeof menu) => {
      menu = cb;
      return () => {};
    },
    codeWindow: {
      onExternalOpen: (cb: typeof external) => {
        external = cb;
        return () => {};
      },
      consumeExternalOpen: async (expected?: string) => {
        if (expected && expected !== announced) return null;
        const claimed = announced;
        announced = null;
        return claimed;
      },
      saveFile: async()=>"/copy.stcw",
      loadFile,
    },
  });
  const recordings = { current: {} };
  const { result } = renderHook(() =>
    useRuntimeCodeWindowDocument(recordings, warn),
  );
  const deliver = async (path: string) =>
    act(async () => {
      announced = path;
      external(path);
    });
  return {
    first,
    loadFile,
    result,
    recordings,
    warn,
    layout,
    response,
    openWindow,
    deliver,
    notify: async () => act(async () => external(first)),
    choose: async () => act(async () => menu()),
  };
}

it('claims a startup path once and returns to the edited working document through either entry', async () => {
  const {
    first,
    loadFile,
    result,
    openWindow,
    layout,
    choose,
    deliver,
    notify,
    recordings,
  } = setup();
  await notify();
  expect(loadFile).toHaveBeenCalledTimes(1);
  expect(result.current.canvasGeneration).toBe(1);
  const edited = { ...layout, name: 'Unsaved' };
  act(() => result.current.setSessionLayout(edited));
  recordings.current = { active: {} };
  await choose();
  await deliver(first);
  expect(openWindow).toHaveBeenCalledTimes(3);
  expect(result.current.sessionLayout).toBe(edited);
  expect(result.current.canvasGeneration).toBe(1);
});

it('keeps an active interval on its owner and distinguishes different revisions even with the same IDs', async () => {
  const { first, loadFile, response, result, recordings, warn, deliver } =
    setup();
  await act(async () => {});
  recordings.current = { active: {} };
  await deliver('/two.stcw');
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('記録中'));
  expect(result.current.sessionFilePath).toBe(first);
  recordings.current = {};
  for (const work of ['digest-a.stcw', 'digest-a.stcw', 'digest-b.stcw']) {
    loadFile.mockResolvedValueOnce(response(work));
    await deliver('/source.CWcode2SC');
  }
  expect(result.current.canvasGeneration).toBe(3);
  expect(result.current.sessionFilePath).toBe('digest-b.stcw');
});

it('does not replace the latest selection when a slower read completes', async () => {
  const { loadFile, response, result, deliver } = setup();
  await act(async () => {});
  let finish = () => {};
  loadFile.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () => resolve(response('/slow.stcw'));
      }),
  );
  await deliver('/slow.stcw');
  await deliver('/fast.stcw');
  await act(async () => finish());
  expect(result.current.sessionFilePath).toBe('/fast.stcw');
  expect(result.current.canvasGeneration).toBe(2);
});

it('explicitly reopens a saved report in Report unless a code is still being recorded', async () => {
  const { first, loadFile, result, recordings, choose, deliver } = setup();
  await act(async () => {});
  loadFile.mockResolvedValue({ filePath: first, codeWindow: JSON.parse(scrum) });
  await choose();
  expect(result.current.sessionLayout?.report?.cards).toHaveLength(1);
  const generation = result.current.canvasGeneration;
  recordings.current = { active: {} };
  await deliver(first);
  expect(result.current.canvasGeneration).toBe(generation);
  recordings.current = {};
  await choose();
  expect(result.current.canvasGeneration).toBe(generation + 1);
});

it('protects sibling writers on both saves when copying a template and keeps the original on failure', async () => {
  let create: (template: 'scrum') => void = () => {};
  const saveFile = vi
    .fn()
    .mockResolvedValueOnce('/fixture/New.stcw')
    .mockResolvedValueOnce(null);
  vi.stubGlobal('electronAPI', {
    codeWindow: { saveFile },
    onCreateCodeWindowFile: (handler: typeof create) => {
      create = handler;
      return () => {};
    },
  });
  const warn = vi.fn();
  const { result } = renderHook(() =>
    useRuntimeCodeWindowDocument({ current: {} }, warn),
  );
  result.current.additionalFiles.current.add('/fixture/Busy.stcw');
  await act(async () => create('scrum'));
  expect(saveFile.mock.calls.map((call) => call.slice(1))).toEqual([
    [undefined, ['/fixture/Busy.stcw']],
    ['/fixture/New.stcw', ['/fixture/Busy.stcw']],
  ]);
  expect(result.current.sessionLayout).toBeNull();
  expect(result.current.activeFile.current).toBeNull();
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('現在の文書'));
});

it('revalidates the same path without losing edits and drops approval on Save As',async()=>{
 const {layout,deliver,loadFile,first,result,response,notify}=setup();
 await notify();
 const original={...response(first),verifiedFamily:true as const};
 const edited={...layout,name:'Changed'};
 act(()=>result.current.setSessionLayout(edited));
 loadFile.mockResolvedValueOnce(original);
 await deliver(first);
 expect(result.current.verified).toEqual(layout);
 expect(result.current.sessionLayout).toBe(edited);
 await deliver(first);
 expect(result.current.verified).toBeUndefined();
 loadFile.mockResolvedValueOnce(original);
 await deliver(first);
 expect(result.current.verified).toEqual(layout);
 await act(async()=>result.current.saveLayout({type:'save-layout',layout:edited,saveAs:true}));
 expect(result.current.sessionFilePath).toBe('/copy.stcw');
 expect(result.current.verified).toBeUndefined();
});
