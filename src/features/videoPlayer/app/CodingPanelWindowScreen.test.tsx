// @vitest-environment jsdom
import { Profiler } from 'react';
import * as projection from '../components/Controls/domain/nativeRecordingEdges';
import { getAppTheme } from '../../../theme';
import { ThemeProvider } from '@mui/material/styles';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { CodingPanelWindowSyncPayload } from '../../../types/ipc/codingPanelWindow';
import { CodingPanelWindowScreen } from './CodingPanelWindowScreen';

const bridge = vi.hoisted(() => ({
  send: vi.fn(),
  sync: (_payload: CodingPanelWindowSyncPayload): void => {},
}));
vi.mock('../components/Controls/gateways/codingPanelWindowGateway', () => ({
  subscribeCodingPanelWindowSync: (sync: typeof bridge.sync) => {
    bridge.sync = sync;
    return () => {};
  },
  sendCodingPanelWindowCommand: bridge.send,
}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('keeps one link diagnostic and discards the pending batch when another document owns the same layout', () => {
  const errors = vi.spyOn(console, 'error');
  const payload: CodingPanelWindowSyncPayload = {
    codeWindowDocumentId: 'one',
    activeMode: 'code',
    teamNames: [],
    activeActions: [],
    activeRecordings: {},
    primaryAction: null,
    activeLabelButtons: {},
    isRecording: false,
    labelSelections: {},
    selectedTimelineLabels: [],
    statusMessage: null,
    hotkeys: [],
    customLayout: {
      id: 'shared',
      name: 'Window',
      canvasWidth: 480,
      canvasHeight: 320,
      nativeDraft: {
        format: 'sportscode-edit-only-v1',
        offsetX: 0,
        offsetY: 0,
        omittedWindowFields: [],
        omittedButtonFields: [],
        omittedScriptFields: [],
        omittedLinkFields: [],
        fallbackRefs: [],
        links: [{ kind: 1, ref: 8, from: 3, to: 4, unresolved: false }],
      },
      buttons: [3, 4].map((ref) => ({
        type: 'native',
        name: 'Code ' + ref,
        id: 'native-ref-' + ref,
        x: 0,
        y: ref * 30,
        width: 80,
        height: 24,
        nativeOrigin: { ref, kind: 0, role: 'code' },
      })),
    },
  };
  render(
    <ThemeProvider theme={getAppTheme()}>
      <CodingPanelWindowScreen />
    </ThemeProvider>,
  );
  act(() => bridge.sync(payload));
  fireEvent.click(screen.getByRole('button', { name: 'ボタン名を一括変更' }));
  expect(screen.getByRole('dialog')).toBeTruthy();
  act(() => bridge.sync({ ...payload, codeWindowDocumentId: 'two' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getAllByText(/実行できない純正リンク/)).toHaveLength(1);
  expect(
    screen.getAllByRole('button', { name: 'ボタン名を一括変更' }),
  ).toHaveLength(1);
  expect(
    errors.mock.calls.filter(([message]) =>
      String(message).includes('same key'),
    ),
  ).toHaveLength(0);
  act(() =>
    bridge.sync({
      ...payload,
      codeWindowDocumentId: 'three',
      codeWindowResumeMode: 'code',
    }),
  );
  expect(
    screen.getByRole('button', { name: 'コード' }).getAttribute('aria-pressed'),
  ).toBe('true');
  act(() => bridge.sync({ ...payload, codeWindowDocumentId: 'four' }));
  expect(
    screen.getByRole('button', { name: '編集' }).getAttribute('aria-pressed'),
  ).toBe('true');
});

const transport = [
  { id: 'play-pause', key: 'Space', label: 'Play' },
  { id: 'skip-forward-medium', key: 'Shift+Right', label: 'Forward' },
  { id: 'reverse-playback-slow', key: 'Left', label: 'Reverse' },
  { id: 'delete', key: 'Delete', label: 'Delete' },
  { id: 'action-existing', key: 'v', label: 'Preset' },
];
function openNative(commit = vi.fn()) {
  const payload: CodingPanelWindowSyncPayload = {
    codeWindowDocumentId: 'document',
    documentEditable: true,
    activeMode: 'code',
    teamNames: [],
    activeActions: [],
    activeRecordings: {},
    primaryAction: null,
    activeLabelButtons: {},
    isRecording: false,
    labelSelections: {},
    selectedTimelineLabels: [],
    statusMessage: null,
    hotkeys: transport,
    customLayout: {
      id: 'new',
      name: 'Neutral',
      canvasWidth: 420,
      canvasHeight: 300,
      nativeDraft: {
        format: 'sportscode-edit-only-v1',
        offsetX: 0,
        offsetY: 0,
        omittedWindowFields: [],
        omittedButtonFields: [],
        omittedScriptFields: [],
        omittedLinkFields: [],
        fallbackRefs: [],
        links: [],
      },
      buttons: [
        {
          type: 'native',
          name: 'Control',
          id: 'original',
          x: 0,
          y: 0,
          width: 100,
          height: 30,
          nativeOrigin: {
            ref: 3,
            kind: 0,
            role: 'code',
            shortcut: {
              keyCode: 8,
              keys: 'c',
              unmodifiedKeys: 'c',
              modifierFlags: 0,
            },
          },
        },
      ],
    },
  };
  render(
    <ThemeProvider theme={getAppTheme()}>
      <Profiler id="writer" onRender={commit}><CodingPanelWindowScreen /></Profiler>
    </ThemeProvider>,
  );
  act(() => bridge.sync(payload));
  bridge.send.mockClear();
  return payload;
}
const space = { key: ' ', code: 'Space' };
const letter = { key: 'c', code: 'KeyC' };
const modeButton = (name: string) =>
  screen.getByRole('button', { name });
const pointer = (name: string) => {
  const target = modeButton(name);
  target.focus();
  fireEvent.click(target, { detail: 1 });
};
const play = { type: 'hotkey-key-down', hotkeyId: 'play-pause' };
const codePress = {
  type: 'custom-button-click',
  documentId: 'document',
  buttonId: 'original',
};
it('uses neutral playback on first native open and keeps edit shortcuts and local controls separate', () => {
  openNative();
  expect(modeButton('編集').getAttribute('aria-pressed')).toBe('true');
  fireEvent.keyDown(document.body, space);
  fireEvent.keyDown(document.body, { ...space, repeat: true });
  fireEvent.keyDown(document.body, letter);
  fireEvent.keyDown(document.body, { key: 'v', code: 'KeyV' });
  fireEvent.keyDown(document.body, { key: 'Delete', code: 'Delete' });
  expect(
    bridge.send.mock.calls.filter(
      ([command]) =>
        command.type === 'hotkey-key-down' ||
        command.type === 'custom-button-click',
    ),
  ).toEqual([[play]]);
  modeButton('保存').focus();
  bridge.send.mockClear();
  fireEvent.keyDown(document.activeElement!, space);
  expect(bridge.send).not.toHaveBeenCalled();
});
it.each([
  ['編集', '保存', false],
  ['編集', '別名保存', true],
  ['Report', '保存', false],
  ['Report', '別名保存', true],
] as const)('returns Space to playback after a pointer click in %s on %s only', (mode, name, saveAs) => {
  openNative();
  pointer(mode);
  bridge.send.mockClear();
  pointer(name);
  fireEvent.keyDown(document.activeElement!, space);
  expect(bridge.send.mock.calls).toEqual([
    [expect.objectContaining({ type: 'save-layout', saveAs })],
    [play],
  ]);

  const target = modeButton(name);
  target.focus();
  bridge.send.mockClear();
  fireEvent.keyDown(target, space);
  fireEvent.click(target, { detail: 0 });
  expect(document.activeElement).toBe(target);
  expect(bridge.send).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ type: 'save-layout', saveAs }),
  );
});
it.each(['コード', 'ラベル', '編集', 'Report'])(
  'restores Space on re-click of %s while retaining keyboard activation',
  (mode) => {
    openNative();
    pointer(mode);
    pointer(mode);
    bridge.send.mockClear();
    fireEvent.keyDown(document.activeElement!, space);
    expect(bridge.send).toHaveBeenCalledExactlyOnceWith(play);
    bridge.send.mockClear();
    const target = modeButton(mode);
    target.focus();
    fireEvent.click(target, { detail: 0 });
    expect(document.activeElement).toBe(target);
    fireEvent.keyDown(target, space);
    expect(bridge.send).not.toHaveBeenCalled();
  },
);
it('honours the composition session even if a key is unmarked and resumes on the first committed key', () => {
  openNative();
  pointer('コード');
  const target = document.activeElement!;
  bridge.send.mockClear();
  fireEvent.compositionStart(target);
  for (const input of [space, letter, { key: 'ArrowLeft', code: 'ArrowLeft' }])
    fireEvent.keyDown(target, input);
  fireEvent.compositionEnd(target);
  expect(bridge.send).not.toHaveBeenCalled();
  fireEvent.keyDown(target, space);
  fireEvent.keyDown(target, letter);
  fireEvent.keyDown(target, { ...letter, repeat: true });
  expect(bridge.send.mock.calls).toEqual([[play], [codePress]]);
});
it('releases one owned shuttle, not every remote key, when focus moves', () => {
  openNative();
  pointer('コード');
  const right = { key: 'ArrowRight', code: 'ArrowRight' };
  bridge.send.mockClear();
  fireEvent.keyDown(window, { ...right, shiftKey: true });
  fireEvent.keyUp(window, { key: 'Shift', code: 'ShiftLeft' });
  fireEvent.keyUp(window, { key: 'a', code: 'KeyA' });
  expect(bridge.send).toHaveBeenCalledTimes(1);
  fireEvent.blur(window);
  fireEvent.keyUp(window, right);
  expect(bridge.send.mock.calls).toEqual([
    [{ type: 'hotkey-key-down', hotkeyId: 'skip-forward-medium' }],
    [{ type: 'hotkey-key-up', hotkeyId: 'skip-forward-medium' }],
  ]);
});

it('uses the exact native shortcut ahead of the camera only while its button is actionable', () => {
  const payload = openNative();
  const angle = { id: 'toggle-angle2', label: 'Camera', key: 'C' };
  const changeAngle = { type: 'hotkey-key-down', hotkeyId: angle.id };
  act(() => bridge.sync({ ...payload, hotkeys: [angle, ...transport] }));
  pointer('コード');
  bridge.send.mockClear();
  fireEvent.keyDown(document.body, letter);
  fireEvent.keyDown(document.body, { ...letter, repeat: true });
  fireEvent.keyDown(document.body, { ...letter, isComposing: true });
  fireEvent.keyDown(document.body, space);
  expect(bridge.send.mock.calls).toEqual([[codePress], [play]]);
  fireEvent.keyDown(document.body, { ...letter, code: 'KeyX' });
  expect(bridge.send.mock.calls.at(-1)).toEqual([changeAngle]);
  pointer('ラベル');
  bridge.send.mockClear();
  fireEvent.keyDown(document.body, letter);
  expect(bridge.send.mock.calls).toEqual([[changeAngle]]);
  pointer('編集');
  bridge.send.mockClear();
  fireEvent.keyDown(document.body, letter);
  expect(bridge.send).not.toHaveBeenCalled();
});

it('keeps camera-before-team order even when the floating window is listening', () => {
  const payload = openNative();
  const angle = { id: 'toggle-angle1', key: 'Shift+1', label: 'Camera' };
  const team = { id: 'action-away-pass', key: 'Shift+1', label: 'Away' };
  act(() => bridge.sync({ ...payload, hotkeys: [angle, team] }));
  pointer('コード');
  bridge.send.mockClear();
  fireEvent.keyDown(document.body, { key: '!', code: 'Digit1', shiftKey: true });
  expect(bridge.send.mock.calls).toEqual([[{ type: 'hotkey-key-down', hotkeyId: angle.id }]]);
});

it('resolves the key and canvas together and commits once per cloned Code sync, including the next Edit draft', () => {
  const commits = vi.fn();
  const resolve = vi.spyOn(projection, 'resolveRecordingLayout');
  const payload = openNative(commits);
  pointer('コード');
  const next = structuredClone(payload);
  next.customLayout!.name = 'Updated layout';
  next.customLayout!.buttons[0].name = 'Updated control';
  next.activeCanvasButtonIds = ['original'];
  next.isRecording = true;
  commits.mockClear();
  resolve.mockClear();
  act(() => bridge.sync(next));
  expect(screen.getByText('Updated control')).toBeTruthy();
  expect([commits.mock.calls.length, resolve.mock.calls.length]).toEqual([1,1]);
  act(() => bridge.sync({...next,isRecording:false,activeCanvasButtonIds:[]}));
  pointer('編集');
  expect(screen.getByText('Updated control')).toBeTruthy();
});

it('does not apply linked-label display privileges to the recording projection', () => {
  const payload = openNative();
  pointer('コード');
  const layout = {
    id: 'guarded', name: 'Guarded', canvasWidth: 300, canvasHeight: 120,
    buttons: [{
      id: 'local', name:'Local', type:'action' as const, x:0, y:0, width:120, height:48,
      scriptSource: 'SHOW "Reference only"', showScriptOutput:true,
    }],
  };
  const resolved = projection.resolveRecordingLayout(layout);
  expect(resolved.output.get('local')).toBe('Reference only');
  vi.spyOn(projection,'resolveRecordingLayout').mockReturnValue({
    ...resolved, unavailable:new Set(['local']),
  });
  act(() => bridge.sync({...payload,customLayout:layout}));
  expect(screen.queryByLabelText('SHOW 出力')).toBeNull();
});

it('shows owner percentages and artwork in the floating window without granting a label writer', async()=>{
  const {mkdtempSync,readFileSync,rmSync}=await import('node:fs');
  const {join}=await import('node:path');
  const {tmpdir}=await import('node:os');
  const {execFileSync}=await import('node:child_process');
  const {readFamily}=await import('../../../../electron/src/sportscodeWindow/recordingProfile');
  const {bindDirect}=await import('../components/Controls/domain/nativeLinks/direct');
  const {percentagePreviews}=await import('../components/Controls/domain/reportMetrics');
  const dir=mkdtempSync(join(tmpdir(),'detached-layers-'));
  try {
    execFileSync(process.platform==='win32'?'python':'python3',['-B','scripts/tests/synthetic-links.py',dir]);
    const doc=readFamily(readFileSync(join(dir,'dial')),'Percent');
    const direct=bindDirect(doc,doc);
    const owner=projection.resolveRecordingLayout(doc,[],undefined,[],[],direct);
    expect(owner.passive).toBeUndefined();
    const instanceCounts=percentagePreviews(owner,doc.buttons.slice(0,2).map((b,i)=>({
      id:b.id,actionName:b.name,startTime:0,endTime:i?4:6,labels:[],memo:'',
    })));
    expect(instanceCounts).toHaveLength(1);
    const payload:CodingPanelWindowSyncPayload={
      codeWindowDocumentId:'floating',codeWindowResumeMode:'code',activeMode:'code',
      teamNames:[],activeActions:[],activeRecordings:{},primaryAction:null,
      activeLabelButtons:{},isRecording:false,labelSelections:{},selectedTimelineLabels:[],
      statusMessage:null,hotkeys:[],customLayout:doc,inferredNativeLinks:true,instanceCounts,
    };
    const {container}=render(<ThemeProvider theme={getAppTheme()}><CodingPanelWindowScreen/></ThemeProvider>);
    act(()=>bridge.sync(payload));
    const view=(key:string)=>container.querySelector<HTMLElement>(
      '[data-code-window-button="'+doc.buttons.find(b=>b.scriptIdentifier===key)!.id+'"]')!;
    expect(view('north').textContent).toContain('60%');
    expect(getComputedStyle(view('slice59')).visibility).toBe('hidden');
    expect(getComputedStyle(view('slice60')).visibility).toBe('visible');
    bridge.send.mockClear();
    fireEvent.click(view('slice60'));
    fireEvent.click(view('north'));
    expect(bridge.send).not.toHaveBeenCalled();
    act(()=>bridge.sync({...payload,inferredNativeLinks:undefined}));
    expect(view('north').textContent).not.toContain('60%');
  } finally {rmSync(dir,{recursive:true,force:true});}
});
