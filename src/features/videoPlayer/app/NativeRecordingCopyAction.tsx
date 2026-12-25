import React, { useMemo, useState } from 'react';
import { Button, Stack, Typography } from '@mui/material';
import { ulid } from 'ulid';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../types/settings/coreTypes';
import { previewLocalRecordingCopy } from './localRecordingCopy';

export function NativeRecordingCopyAction({
  layout,
  source,
  onCreate,
}: {
  layout: CodeWindowLayout;
  source: CodeWindowButton;
  onCreate: (layout: CodeWindowLayout, id: string) => void;
}) {
  const [selection, setSelection] = useState<{
    id: string;
    target: 'action' | 'label';
  } | null>(null);
  const asLabel = selection?.target === 'label';
  const preview = useMemo(
    () =>
      selection
        ? previewLocalRecordingCopy(
            layout,
            source.id,
            selection.id,
            selection.target,
          )
        : null,
    [layout, source.id, selection],
  );
  if (!selection || !preview)
    return (
      <Stack direction="row" spacing={0.5} flexWrap="wrap">
        <Button
          size="small"
          onClick={() => setSelection({ id: ulid(), target: 'action' })}
        >
          録画ボタンとしてコピー…
        </Button>
        {source.nativeOrigin?.role === 'label' && (
          <Button
            size="small"
            onClick={() => setSelection({ id: ulid(), target: 'label' })}
          >
            ラベルボタンとしてコピー…
          </Button>
        )}
      </Stack>
    );
  return (
    <Stack
      spacing={0.5}
      sx={{ p: 1 }}
      aria-label={
        asLabel ? 'ラベルボタンのプレビュー' : '録画ボタンのプレビュー'
      }
    >
      {preview.ok ? (
        <>
          <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
            {asLabel ? 'ラベルグループ' : '録画名'}：{preview.recordingName}
          </Typography>
          {asLabel && (
            <Typography variant="body2">
              ラベル値：{preview.labelValue}
            </Typography>
          )}
          <Typography variant="caption">
            {asLabel
              ? '記録中またはラベルモードで選択した場面に、手動で付けるラベルを追加します。'
              : 'キャンバスの末尾にローカルの録画ボタンを追加します。'}
            元のID・リンク・録画設定はコピーしません。
            {preview.copiedRecordingKey
              ? `コードウィンドウで使うキー：${preview.copiedRecordingKey}（割当が競合する場合は無効）`
              : source.workingShortcut
                ? '作業用のキーは元のボタンに残し、コピーには割り当てません。'
                : source.nativeOrigin?.shortcut &&
                ('元のキー割当は参照用に保持します。' + (preview.shortcutIssue ?? ''))}
          </Typography>
          {source.scriptSource?.trim() && (
            <details>
              <summary>コピーするスクリプト</summary>
              <pre
                style={{
                  whiteSpace: 'pre-wrap',
                  overflowWrap: 'anywhere',
                  maxHeight: 144,
                  overflow: 'auto',
                }}
              >
                {source.scriptSource}
              </pre>
            </details>
          )}
          <Button
            size="small"
            onClick={() => onCreate(preview.layout, selection.id)}
          >
            {asLabel ? 'ラベルボタンを追加' : '録画ボタンを追加'}
          </Button>
        </>
      ) : (
        <Typography variant="body2" color="error">
          {preview.reason}
        </Typography>
      )}
      <Button size="small" onClick={() => setSelection(null)}>
        キャンセル
      </Button>
    </Stack>
  );
}
