import React, { useState } from 'react';
import { Button, Box } from '@mui/material';
import type { CodingPanelWindowSyncPayload } from '../../../types/ipc/codingPanelWindow';
import { canSendLabelState } from '../../../types/settings/linkedLabelPair';
import { sendCodingPanelWindowCommand as send } from '../components/Controls/gateways/codingPanelWindowGateway';

interface ActionsProps {
  payload: CodingPanelWindowSyncPayload;
  surface: React.RefObject<HTMLDivElement | null>;
}

export function WriterActions({
  payload,
  surface,
}: ActionsProps): React.ReactElement | null {
  const [selection, setSelection] = useState('');
  const [confirm, setConfirm] = useState<string>();
  const {
    codeWindowDocumentId: documentId,
    writerView,
    otherWriter,
    destinations,
    recordingTarget,
  } = payload;
  if (!documentId) return null;
  const focus = () => surface.current?.focus({ preventScroll: true });
  const disabled = !payload.documentEditable;
  const style = { whiteSpace: 'nowrap', flexShrink: 0 };
  const visible = destinations?.active;
  const selected = destinations?.names.includes(selection)
    ? selection
    : visible;
  return (
    <>
      {payload.customLayout &&
        canSendLabelState(payload.customLayout) &&
        payload.codeWindowFilePath && (
          <Button
            size="small"
            sx={style}
            disabled={disabled}
            onClick={() => {
              focus();
              send({ type: 'open-linked-labels', documentId });
            }}
          >
            連動ラベルを開く
          </Button>
        )}
      {!writerView &&
        !otherWriter &&
        !destinations &&
        payload.captureClock &&
        (confirm === payload.captureClock.sessionId ? (
          <>
            <Box component="span" sx={{ ...style, fontSize: 12 }}>
              この試合を複数タイムライン形式（v3）で保存します。
            </Box>
            <Button
              disabled={disabled}
              size="small"
              sx={style}
              onClick={() => {
                focus();
                setConfirm(undefined);
                setSelection('サブ');
                send({
                  type: 'prepare-capture-pair',
                  documentId,
                  sessionId: confirm,
                });
              }}
            >
              メインとサブを作成
            </Button>
            <Button
              size="small"
              sx={style}
              onClick={() => {
                focus();
                setConfirm(undefined);
              }}
            >
              やめる
            </Button>
          </>
        ) : (
          <Button
            disabled={disabled}
            size="small"
            sx={style}
            onClick={() => setConfirm(payload.captureClock?.sessionId)}
          >
            収録に記録先を追加
          </Button>
        ))}
      {!writerView && !otherWriter && destinations && (
        <Box
          component="label"
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.5,
            fontSize: 12,
            ...style,
          }}
        >
          追加窓の記録先
          <select
            aria-label="追加窓の記録先"
            value={selected}
            disabled={disabled}
            style={{ maxWidth: 160 }}
            onChange={(e) => setSelection(e.currentTarget.value)}
          >
            {destinations.names.map((name) => (
              <option key={name} value={name}>
                {name}
                {name === visible ? '（表示中）' : ''}
              </option>
            ))}
          </select>
        </Box>
      )}
      {!writerView && (
        <Button
          size="small"
          sx={style}
          disabled={disabled}
          onClick={() => {
            focus();
            send({
              type: 'open-writer',
              documentId,
              target:
                !otherWriter && destinations && selected
                  ? { name: selected, lease: destinations.lease }
                  : undefined,
            });
          }}
        >
          {otherWriter
            ? '記録窓に戻る' + (otherWriter.pending ? '（記録中）' : '')
            : '記録窓を追加'}
        </Button>
      )}
      {otherWriter?.target && (
        <Box component="span" sx={{ ...style, fontSize: 12 }}>
          追加窓 → {otherWriter.target}
        </Box>
      )}
      {recordingTarget && (
        <>
          <strong>記録先「{recordingTarget.name}」（非表示）</strong>
          {(['undo', 'redo'] as const).map((direction) => (
            <Button
              size="small"
              key={direction}
              sx={style}
              disabled={
                disabled ||
                payload.isRecording ||
                !(direction === 'undo'
                  ? recordingTarget.canUndo
                  : recordingTarget.canRedo)
              }
              onClick={() => {
                focus();
                send({ type: 'writer-history', documentId, direction });
              }}
            >
              {direction === 'undo' ? '記録先を元に戻す' : '記録先をやり直す'}
            </Button>
          ))}
        </>
      )}
    </>
  );
}
