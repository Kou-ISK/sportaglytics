import { Button, Stack } from '@mui/material';
import { useLayoutEffect, type ReactElement, type RefObject } from 'react';
import {
  findMatchingHotkey,
  matchesHotkeyEvent,
  parseElectronKey,
  shouldYieldWorkspaceKey,
} from '../../../hooks/globalHotkeyUtils';
import type { CodingPanelWindowSyncPayload, FinishActiveCodes } from '../../../types/ipc/codingPanelWindow';
import { resolveArchivedShortcut } from '../../../types/settings/archivedRecordingShortcut';
import { macKeyboardCodes } from '../../../types/settings/macKeyboardCodes';
import { sendCodingPanelWindowCommand } from '../components/Controls/gateways/codingPanelWindowGateway';
import { suppressRecordingInput } from './recordingKeyOwnership';

type Props = {
  payload: CodingPanelWindowSyncPayload;
  surface: RefObject<HTMLDivElement | null>;
};

// Check the saved document too. Even an ambiguous or currently dormant
// assignment must never fall through to an unrelated destructive shortcut.
export function claimed(key: 'Escape' | 'Tab' | '=', payload: CodingPanelWindowSyncPayload, shiftKey = false) {
  const code = key === '=' ? 'Equal' : key;
  const event = { key, code, ctrlKey: key === '=', metaKey: false, altKey: false, shiftKey };
  if (findMatchingHotkey(event, payload.hotkeys.filter(h => !h.disabled))) return true;
  return payload.customLayout?.buttons.some(button => {
    if (button.workingShortcut) {
      const key = button.workingShortcut.key;
      return !!key && matchesHotkeyEvent(event, parseElectronKey(key));
    }
    if (button.hotkey && matchesHotkeyEvent(event, parseElectronKey(button.hotkey))) return true;
    const saved = button.nativeOrigin?.shortcut ?? button.copiedShortcutEvent;
    if (!saved) return button.nativeOrigin?.shortcutReadStatus === 'unreadable';
    const resolved = resolveArchivedShortcut(saved);
    if ('reason' in resolved) {
      const character = key === 'Escape' ? '\u001b' : key === 'Tab' ? '\t' : '=';
      return macKeyboardCodes[saved.keyCode] === code ||
        saved.keys === character || saved.unmodifiedKeys === character;
    }
    const chord = resolved.chord;
    return chord.code === code && chord.ctrlKey === event.ctrlKey && !chord.altKey && !chord.metaKey && chord.shiftKey === shiftKey;
  });
}

function ownsSurface(event: KeyboardEvent, surface: Props['surface']) {
  return document.hasFocus() &&
    (event.target === surface.current || event.target === document.body) &&
    !event.repeat && !event.metaKey && !event.ctrlKey && !event.altKey &&
    event.key === event.code && !shouldYieldWorkspaceKey(event) && !suppressRecordingInput(event) &&
    !document.querySelector('dialog[open], [aria-modal="true"], [role="menu"]');
}

export function LabelNavigationActions({ payload, surface }: Props): ReactElement | null {
  const cursor = payload.documentEditable && payload.activeMode === 'label' &&
    !payload.isRecording ? payload.labelNavigation?.cursor : undefined;
  const forward = !claimed('Tab', payload);
  const backward = !claimed('Tab', payload, true);
  useLayoutEffect(() => {
    if (!cursor) return;
    const handle = (event: KeyboardEvent) => {
      if ((event.shiftKey ? cursor.position === 1 : cursor.position === cursor.total) ||
          event.key !== 'Tab' || !ownsSurface(event, surface) ||
          !(event.shiftKey ? backward : forward)) return;
      event.preventDefault();
      sendCodingPanelWindowCommand({
        type: 'label-step', token: cursor.token, direction: event.shiftKey ? -1 : 1,
      });
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, [cursor, surface, forward, backward]);

  if (!cursor) return null;
  const step = (direction: 1 | -1) => {
    sendCodingPanelWindowCommand({ type: 'label-step', token: cursor.token, direction });
    surface.current?.focus({ preventScroll: true });
  };
  return (
    <Stack direction="row" alignItems="center" sx={{ flexShrink: 0 }}>
      <Button size="small" aria-label="前の場面" title={backward ? '前の場面 (Shift+Tab)' : '前の場面'}
        disabled={cursor.position === 1} onClick={() => step(-1)}>前へ</Button>
      <span role="status" aria-label="ラベル対象の場面">{cursor.position}/{cursor.total}</span>
      <Button size="small" aria-label="次の場面" title={forward ? '次の場面 (Tab)' : '次の場面'}
        disabled={cursor.position === cursor.total} onClick={() => step(1)}>次へ</Button>
    </Stack>
  );
}

export function ActiveCodeActions({ payload, surface }: Props): ReactElement | null {
  const { activeCodeBatch: batch, codeWindowDocumentId: documentId } = payload;
  const tab = !claimed('Tab', payload);
  const escape = !claimed('Escape', payload);
  const enabled = payload.documentEditable && payload.activeMode === 'code' &&
    payload.isRecording && batch && documentId;

  useLayoutEffect(() => {
    if (!enabled || !batch || !documentId) return;
    const handle = (event: KeyboardEvent) => {
      if (event.shiftKey || !ownsSurface(event, surface)) return;
      const action = tab && event.key === 'Tab' ? 'close'
        : escape && event.key === 'Escape' ? 'cancel' : undefined;
      if (!action) return;
      event.preventDefault();
      sendCodingPanelWindowCommand({ type: 'finish-active-codes', action, documentId, batch });
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, [enabled, documentId, batch, surface, tab, escape]);

  if (!enabled || !batch || !documentId) return null;
  const finish = (action: FinishActiveCodes['action']) => {
    sendCodingPanelWindowCommand({ type: 'finish-active-codes', action, documentId, batch });
    surface.current?.focus({ preventScroll: true });
  };
  return (
    <Stack direction="row" sx={{ flexShrink: 0 }}>
      <Button size="small" aria-label="記録中のコードをすべて確定"
        title="全終了の対象外のコードを除き、記録をタイムラインに追加します"
        onClick={() => finish('close')}>
        全確定{tab && ' (Tab)'}
      </Button>
      <Button size="small" color="error" aria-label="記録中のコードをすべて取り消す"
        title="未確定のコードと付与したラベルを破棄します。確定済みの場面は残ります"
        onClick={() => finish('cancel')}>
        全取消{escape && ' (Esc)'}
      </Button>
    </Stack>
  );
}
