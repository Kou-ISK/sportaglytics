import { Button, Stack } from '@mui/material';
import { useLayoutEffect, type RefObject } from 'react';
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
function claimed(key: 'Escape' | 'Tab', payload: CodingPanelWindowSyncPayload) {
  const event = { key, code: key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false };
  if (findMatchingHotkey(event, payload.hotkeys.filter(h => !h.disabled))) return true;
  return payload.customLayout?.buttons.some(button => {
    if (button.hotkey && matchesHotkeyEvent(event, parseElectronKey(button.hotkey))) return true;
    const saved = button.nativeOrigin?.shortcut ?? button.copiedShortcutEvent;
    if (!saved) return button.nativeOrigin?.shortcutReadStatus === 'unreadable';
    const resolved = resolveArchivedShortcut(saved);
    if ('reason' in resolved) {
      const character = key === 'Escape' ? '\u001b' : '\t';
      return macKeyboardCodes[saved.keyCode] === key ||
        saved.keys === character || saved.unmodifiedKeys === character;
    }
    const chord = resolved.chord;
    return chord.code === key && !chord.ctrlKey && !chord.altKey && !chord.metaKey && !chord.shiftKey;
  });
}

export function ActiveCodeActions({ payload, surface }: Props) {
  const { activeCodeBatch: batch, codeWindowDocumentId: documentId } = payload;
  const tab = !claimed('Tab', payload);
  const escape = !claimed('Escape', payload);
  const enabled = payload.documentEditable && payload.activeMode === 'code' &&
    payload.isRecording && batch && documentId;

  useLayoutEffect(() => {
    if (!enabled || !batch || !documentId) return;
    const handle = (event: KeyboardEvent) => {
      if (!document.hasFocus() ||
          (event.target !== surface.current && event.target !== document.body)) return;
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey ||
          event.key !== event.code || shouldYieldWorkspaceKey(event) || suppressRecordingInput(event) ||
          document.querySelector('dialog[open], [aria-modal="true"], [role="menu"]')) return;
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
        title="記録中のコードをすべてタイムラインに追加します"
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
