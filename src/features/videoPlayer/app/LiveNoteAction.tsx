import { AutomaticCodeNote } from './AutomaticCodeNote';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import NoteAddOutlined from '@mui/icons-material/NoteAddOutlined';
import {
  useCallback,
  useRef,
  useMemo,
  useLayoutEffect,
  useState,
  type ReactElement,
  type RefObject,
} from 'react';
import { shouldYieldWorkspaceKey } from '../../../hooks/globalHotkeyUtils';
import {
  MAX_LIVE_NOTE_LENGTH,
  type CodingPanelWindowSyncPayload,
  type PendingLiveNote,
} from '../../../types/ipc/codingPanelWindow';
import { sendCodingPanelWindowCommand } from '../components/Controls/gateways/codingPanelWindowGateway';
import { claimed } from './ActiveCodeActions';
import { suppressRecordingInput } from './recordingKeyOwnership';

type Target = PendingLiveNote & { name: string };

export function LiveNoteAction({
  payload,
  surface,
}: {
  payload: CodingPanelWindowSyncPayload;
  surface: RefObject<HTMLDivElement | null>;
}): ReactElement | null {
  const { codeWindowDocumentId: documentId, activeCodeBatch: batch } = payload;
  const composing = useRef(false);
  const [draft, setDraft] = useState<{
    target?: Target;
    text: string;
    sent?: string;
  }>();
  const allowed =
    payload.activeMode === 'code' &&
    payload.isRecording &&
    payload.documentEditable &&
    batch &&
    documentId;
  const targets = useMemo(
    () =>
      allowed
        ? Object.entries(payload.activeRecordings).flatMap(([name, entry]) =>
            entry.liveNote ? [{ name, ...entry.liveNote }] : [],
          )
        : [],
    [allowed, payload.activeRecordings],
  );
  const shortcut = targets.length > 0 && !claimed('=', payload);
  const open = useCallback(() => {
    const target = targets.length === 1 ? targets[0] : undefined;
    setDraft({ target, text: target?.text ?? '' });
  }, [targets]);
  const target = draft?.target;
  const current = target && targets.find((item) => item.id === target.id);
  const saved = draft?.sent && current && current.text === draft.text;
  const close = () => {
    composing.current = false;
    setDraft(undefined);
  };
  useLayoutEffect(() => {
    if (saved) close();
  }, [saved]);
  useLayoutEffect(() => {
    if (!shortcut || draft) return;
    const invoke = (event: KeyboardEvent) => {
      if (
        !document.hasFocus() ||
        (event.target !== surface.current && event.target !== document.body) ||
        event.key !== '=' ||
        event.code !== 'Equal' ||
        !event.ctrlKey ||
        event.shiftKey ||
        event.metaKey ||
        event.altKey ||
        event.repeat ||
        shouldYieldWorkspaceKey(event) ||
        suppressRecordingInput(event) ||
        document.querySelector(
          'dialog[open], [aria-modal="true"], [role="menu"]',
        )
      )
        return;
      event.preventDefault();
      open();
    };
    window.addEventListener('keydown', invoke);
    return () => window.removeEventListener('keydown', invoke);
  }, [shortcut, draft, surface, open]);

  if (!draft && payload.codeNoteRequest && documentId && payload.documentEditable)
    return <AutomaticCodeNote key={payload.codeNoteRequest.id}
      request={payload.codeNoteRequest} documentId={documentId} surface={surface}/>;
  if (!draft && !targets.length) return null;
  const expired =
    !targets.length || (target && (!current || current.text !== target.text));
  const pending = draft?.sent !== undefined && draft.sent === batch;
  const submit = () => {
    if (!draft || !target || expired || pending || !batch || !documentId)
      return;
    if (target.text === draft.text) return close();
    setDraft({ ...draft, sent: batch });
    sendCodingPanelWindowCommand({
      type: 'set-live-note',
      documentId,
      batch,
      note: { id: target.id, text: draft.text },
    });
  };
  return (
    <>
      <IconButton
        data-pending-note={targets.some((t) => t.text)}
        size="small"
        aria-label="記録中のメモ"
        disabled={!targets.length}
        title={shortcut ? '記録中のメモ (Control + =)' : '記録中のメモ'}
        color={targets.some((t) => t.text) ? 'primary' : 'default'}
        onClick={open}
      >
        <NoteAddOutlined fontSize="small" />
      </IconButton>
      <Dialog
        open={!!draft}
        aria-label="記録中のメモ"
        fullWidth
        maxWidth="xs"
        disableRestoreFocus
        onTransitionExited={() =>
          surface.current?.focus({ preventScroll: true })
        }
        onClose={close}
        onKeyDown={(event) => {
          // Keep app shortcuts out of the entire dialog, including the code picker.
          if (
            event.key !== 'Escape' ||
            composing.current ||
            event.nativeEvent.isComposing ||
            event.keyCode === 229
          )
            event.stopPropagation();
        }}
      >
        <DialogTitle>記録中のメモ</DialogTitle>
        <DialogContent dividers>
          {expired && (
            <Alert severity="warning">
              記録が終了または変更されました。入力中のメモは反映されません。
            </Alert>
          )}
          {draft && !target && (
            <Stack spacing={1}>
              <Typography>メモを付けるコードを選択してください。</Typography>
              {targets.map((item) => (
                <Button
                  key={item.id}
                  onClick={() => setDraft({ target: item, text: item.text })}
                >
                  {item.name}
                </Button>
              ))}
            </Stack>
          )}
          {draft && target && (
            <Stack spacing={1}>
              <Typography sx={{ overflowWrap: 'anywhere' }}>
                {target.name}
              </Typography>
              <TextField
                label="場面のメモ"
                fullWidth
                autoFocus
                value={draft.text}
                slotProps={{
                  htmlInput: {
                    maxLength: MAX_LIVE_NOTE_LENGTH,
                    readOnly: !!expired || pending,
                  },
                }}
                onCompositionStart={() => { composing.current = true; }}
                onCompositionEnd={() => { composing.current = false; }}
                onBlur={() => { composing.current = false; }}
                onChange={(event) =>
                  setDraft({ target, text: event.target.value })
                }
                onKeyDown={(event) => {
                  if (composing.current || event.nativeEvent.isComposing || event.keyCode === 229) {
                    event.stopPropagation();
                    return;
                  }
                  if (
                    event.key !== 'Enter' ||
                    event.repeat ||
                    event.shiftKey ||
                    event.ctrlKey ||
                    event.metaKey ||
                    event.altKey
                  )
                    return;
                  event.preventDefault();
                  submit();
                }}
                helperText="Enter で反映し、コード終了時に場面へ保存します。記録を取り消すとメモも破棄されます。"
              />
              {pending && <Typography role="status">反映を確認中…</Typography>}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={close}>
            {expired || pending ? '閉じる' : 'キャンセル'}
          </Button>
          {target && (
            <Button
              variant="contained"
              disabled={!!expired || pending}
              onClick={submit}
            >
              メモを反映
            </Button>
          )}
        </DialogActions>
      </Dialog>
    </>
  );
}
