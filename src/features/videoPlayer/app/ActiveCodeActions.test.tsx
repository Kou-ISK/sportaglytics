// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ActiveCodeActions, LabelNavigationActions } from './ActiveCodeActions';
import type { CodingPanelWindowSyncPayload } from '../../../types/ipc/codingPanelWindow';

const send = vi.hoisted(() => vi.fn());
vi.mock('../components/Controls/gateways/codingPanelWindowGateway', () => ({
  sendCodingPanelWindowCommand: send,
}));
beforeEach(() => { vi.spyOn(document, 'hasFocus').mockReturnValue(true); });
afterEach(() => { cleanup(); send.mockClear(); vi.restoreAllMocks(); });

const payload: CodingPanelWindowSyncPayload = {
  customLayout: null, activeMode: 'code', isRecording: true, teamNames: [], activeActions: [],
  activeRecordings: { A: { startTime: 1 } }, activeLabelButtons: {}, primaryAction: null,
  labelSelections: {}, selectedTimelineLabels: [], statusMessage: null, hotkeys: [],
  documentEditable: true, activeCodeBatch: 'active', codeWindowDocumentId: 'doc',
};
const press = (key: string, extra: KeyboardEventInit = {}, target: Element = document.body) =>
  fireEvent.keyDown(target, { key, code: key, ...extra });

it('keeps Tab and Escape on the coding surface and preserves navigation, editors and IME', () => {
  const surface = { current: document.createElement('div') };
  const view = render(<ActiveCodeActions payload={payload} surface={surface} />);
  view.container.append(surface.current);
  for (const key of ['Tab', 'Escape']) {
    vi.mocked(document.hasFocus).mockReturnValueOnce(false);
    expect(press(key)).toBe(true);
    const modal = document.createElement('div');
    modal.setAttribute('aria-modal', 'true');
    view.container.append(modal);
    expect(press(key)).toBe(true);
    modal.remove();
    for (const change of [
      { shiftKey: true }, { ctrlKey: true }, { altKey: true }, { metaKey: true },
      { repeat: true }, { isComposing: true }, { keyCode: 229 }, { code: 'Unidentified' },
    ]) expect(press(key, change)).toBe(true);
    for (const tag of ['input', 'textarea', 'summary', 'button']) {
      const field = document.createElement(tag);
      view.container.append(field);
      expect(press(key, {}, field)).toBe(true);
    }
  }
  expect(send).not.toHaveBeenCalled();
  expect(press('Tab', {}, surface.current)).toBe(false);
  expect(press('Escape')).toBe(false);
  expect(send.mock.calls.map(([c]) => c.action)).toEqual(['close', 'cancel']);
  view.rerender(<ActiveCodeActions payload={{ ...payload, activeMode: 'label' }} surface={surface} />);
  expect(press('Escape')).toBe(true);
  expect(press('Tab')).toBe(true);
  expect(send).toHaveBeenCalledTimes(2);
});

it('keeps explicit and unresolvable Escape bindings from falling through to cancellation', () => {
  const surface = { current: null };
  const saved = { keyCode: 53, keys: '\u001b', unmodifiedKeys: '\u001b', modifierFlags: 0 };
  const view = render(<ActiveCodeActions surface={surface} payload={{
    ...payload, hotkeys: [{ id: 'reserved', key: 'Escape', label: 'Reserved' }],
  }} />);
  expect(press('Escape')).toBe(true);
  for (const binding of [
    { hotkey: 'Escape' }, { copiedShortcutEvent: saved },
    { copiedShortcutEvent: { ...saved, keys: '?' } },
  ]) {
    view.rerender(<ActiveCodeActions surface={surface} payload={{
      ...payload, customLayout: {
        id: 'cw', name: 'Window', canvasWidth: 50, canvasHeight: 50,
        buttons: [{ id: 'code', name: 'A', type: 'action', width: 40, height: 30, x: 0, y: 0, ...binding }],
      },
    }} />);
    expect(press('Escape')).toBe(true);
  }
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(view.getByRole('button', { name: '記録中のコードをすべて取り消す' }));
  expect(send).toHaveBeenCalledWith({
    type: 'finish-active-codes', batch: 'active', documentId: 'doc', action: 'cancel',
  });
});

it('moves from the label surface only, leaving assigned shortcuts, text and IME alone', () => {
  const surface = { current: document.createElement('div') };
  const active: CodingPanelWindowSyncPayload = { ...payload, activeMode: 'label', isRecording: false,
    labelNavigation: { session: crypto.randomUUID(), cursor: { token: crypto.randomUUID(), total: 4, position: 0 } } };
  const view = render(<LabelNavigationActions surface={surface} payload={active} />);
  view.container.append(surface.current);
  const input = document.createElement('input');
  view.container.append(input);
  for (const init of [{ isComposing: true }, { keyCode: 229 }, { altKey: true }, { repeat: true }])
    expect(press('Tab', init)).toBe(true);
  expect(press('Tab', {}, input)).toBe(true);
  expect(send).not.toHaveBeenCalled();
  expect(press('Tab', {}, surface.current)).toBe(false);
  expect(press('Tab', { shiftKey: true })).toBe(false);
  view.rerender(<LabelNavigationActions surface={surface} payload={{
    ...active, hotkeys: [{ id: 'reserved', key: 'Shift+Tab', label: 'Reserved' }],
  }} />);
  expect(press('Tab', { shiftKey: true })).toBe(true);
  fireEvent.click(view.getByRole('button', { name: '次の場面' }));
  expect(send.mock.calls.map(([c]) => c.direction)).toEqual([1, -1, 1]);
});
