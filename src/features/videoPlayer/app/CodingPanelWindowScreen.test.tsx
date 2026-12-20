// @vitest-environment jsdom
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
  sync: (_payload: CodingPanelWindowSyncPayload): void => {},
}));
vi.mock('../components/Controls/gateways/codingPanelWindowGateway', () => ({
  subscribeCodingPanelWindowSync: (sync: typeof bridge.sync) => {
    bridge.sync = sync;
    return () => {};
  },
  sendCodingPanelWindowCommand: vi.fn(),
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
  act(() => bridge.sync({ ...payload, codeWindowDocumentId: 'three', codeWindowResumeMode: 'code' }));
  expect(screen.getByRole('button', { name: 'コード' }).getAttribute('aria-pressed')).toBe('true');
  act(() => bridge.sync({ ...payload, codeWindowDocumentId: 'four' }));
  expect(screen.getByRole('button', { name: '編集' }).getAttribute('aria-pressed')).toBe('true');
});
