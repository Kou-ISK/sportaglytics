import React, { useState } from 'react';
import { Button, Box } from '@mui/material';
import {
  MAX_EXTRA_WRITERS,
  type CodingPanelWindowSyncPayload,
} from '../../../types/ipc/codingPanelWindow';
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
    writers,
    destinations,
    recordingTarget,
  } = payload;
  if (!documentId) return null;
  const focus = () => surface.current?.focus({ preventScroll: true });
  const disabled = !payload.documentEditable;
  const style = { whiteSpace: 'nowrap', flexShrink: 0 };
  const room = (writers?.length ?? 0) < MAX_EXTRA_WRITERS;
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
      {payload.referenceBadge && (
        <Box
          component="span"
          title="同名の記録窓を区別するための一時番号"
          sx={{ ...style, fontSize: 12 }}
        >
          窓番号 {payload.referenceBadge}
        </Box>
      )}
      {payload.linkedLabels?.choices?.map(({ name, selected, options }) => (
        <Box key={name} component="label" sx={{ ...style, fontSize: 12 }}>
          参照先「{name}」
          <select
            aria-label={'参照先「' + name + '」'}
            disabled={disabled}
            style={{ maxWidth: 210 }}
            value={selected ?? ''}
            onChange={(event) => {
              if (!payload.linkedLabels) return;
              const id = event.currentTarget.value;
              focus();
              send({
                type: 'select-label-source',
                documentId,
                token: payload.linkedLabels.token,
                name,
                id,
              });
            }}
          >
            <option disabled value="">
              参照する記録窓を選択
            </option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.title}
              </option>
            ))}
          </select>
        </Box>
      ))}
      {!writerView &&
        !writers &&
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
      {!writerView && room && destinations && (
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
      {!writerView && room && (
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
                room && destinations && selected
                  ? { name: selected, lease: destinations.lease }
                  : undefined,
            });
          }}
        >
          記録窓を追加
        </Button>
      )}
      {!writerView &&
        writers?.map((writer, index) => (
          <React.Fragment key={writer.view}>
            <Button
              size="small"
              sx={style}
              disabled={disabled}
              onClick={() => {
                focus();
                send({ type: 'open-writer', documentId, resume: writer.view });
              }}
            >
              {'記録窓に戻る' +
                (writer.pending ? '（記録中）' : '') +
                (writers.length > 1
                  ? ' · ' + (index + 2) + ' ' + writer.title
                  : '')}
            </Button>
            {writer.target && (
              <Box component="span" sx={{ ...style, fontSize: 12 }}>
                追加窓 → {writer.target}
              </Box>
            )}
          </React.Fragment>
        ))}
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
