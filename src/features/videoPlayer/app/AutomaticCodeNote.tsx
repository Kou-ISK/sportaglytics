import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TextField,
  Typography,
} from '@mui/material';
import {
  MAX_LIVE_NOTE_LENGTH,
  type CodeNoteRequest,
} from '../../../types/ipc/codingPanelWindow';
import { sendCodingPanelWindowCommand } from '../components/Controls/gateways/codingPanelWindowGateway';

export function AutomaticCodeNote({
  request,
  documentId,
  surface,
}: {
  request: CodeNoteRequest;
  documentId: string;
  surface: RefObject<HTMLDivElement | null>;
}) {
  const composing = useRef(false);
  const sent = useRef(false);
  const [text, setText] = useState('');
  const [ready, setReady] = useState(false);
  // Don't stack over manual Live Notes, confirmation dialogs or another input.
  useEffect(() => {
    const available = () => {
      const focused = document.activeElement;
      if (
        focused?.matches('input,textarea,[contenteditable="true"]') ||
        document.querySelector('dialog[open],[aria-modal="true"],[role="menu"]')
      )
        return;
      setReady(true);
    };
    if (ready) return;
    const observer = new MutationObserver(available);
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener('focusin', available);
    document.addEventListener('focusout', available);
    available();
    return () => {
      observer.disconnect();
      document.removeEventListener('focusin', available);
      document.removeEventListener('focusout', available);
    };
  }, [ready]);
  useEffect(() => {
    if (!ready) return;
    return () => {
      requestAnimationFrame(() => {
        if (
          document.hasFocus() &&
          document.activeElement === document.body &&
          !document.querySelector('[aria-modal="true"]')
        )
          surface.current?.focus({ preventScroll: true });
      });
    };
  }, [ready, surface]);
  function answer(value: string) {
    if (sent.current || composing.current) return;
    sent.current = true;
    sendCodingPanelWindowCommand({
      type: 'answer-code-note',
      documentId,
      note: { id: request.id, text: value },
    });
  }
  if (!ready) return null;
  const title =
    request.when === 'activation' ? '記録開始時のメモ' : '記録終了時のメモ';
  return (
    <Dialog
      open
      fullWidth
      maxWidth="xs"
      disableRestoreFocus
      aria-label={title}
      disableEscapeKeyDown
      onKeyDown={(e) => {
        e.stopPropagation();
        if (
          e.key === 'Escape' &&
          !e.repeat &&
          !composing.current &&
          !e.nativeEvent.isComposing &&
          e.keyCode !== 229
        ) {
          e.preventDefault();
          answer('');
        }
      }}
    >
      <DialogTitle>{title}</DialogTitle>
      <DialogContent dividers>
        <Typography sx={{ overflowWrap: 'anywhere', mb: 1 }}>
          {request.name}
        </Typography>
        <TextField
          label="場面のメモ"
          fullWidth
          autoFocus
          value={text}
          slotProps={{ htmlInput: { maxLength: MAX_LIVE_NOTE_LENGTH } }}
          onChange={(e) =>
            setText(e.target.value.replaceAll(String.fromCharCode(0), ''))
          }
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={() => {
            composing.current = false;
          }}
          onBlur={() => {
            composing.current = false;
          }}
          onKeyDown={(e) => {
            if (
              e.key !== 'Enter' ||
              e.repeat ||
              e.shiftKey ||
              e.metaKey ||
              e.altKey ||
              e.ctrlKey ||
              composing.current ||
              e.nativeEvent.isComposing ||
              e.keyCode === 229
            )
              return;
            e.preventDefault();
            answer(text);
          }}
          helperText="Enter でメモを追加します。Esc で入力だけを取り消します。"
        />
      </DialogContent>
      <DialogActions>
        <Button onClick={() => answer('')}>スキップ</Button>
        <Button variant="contained" onClick={() => answer(text)}>
          メモを追加
        </Button>
      </DialogActions>
    </Dialog>
  );
}
