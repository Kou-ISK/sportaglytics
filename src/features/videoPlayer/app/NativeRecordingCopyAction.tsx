import React, { useMemo, useState } from 'react';
import { Button, Stack, Typography } from '@mui/material';
import { ulid } from 'ulid';
import type { CodeWindowButton, CodeWindowLayout } from '../../../types/settings/coreTypes';
import { previewLocalRecordingCopy } from './localRecordingCopy';

export function NativeRecordingCopyAction({
  layout, source, onCreate,
}: {
  layout: CodeWindowLayout;
  source: CodeWindowButton;
  onCreate: (layout: CodeWindowLayout, id: string) => void;
}) {
  const [id, setId] = useState<string | null>(null);
  const preview = useMemo(
    () => id ? previewLocalRecordingCopy(layout, source.id, id) : null,
    [layout, source.id, id],
  );
  if (!id || !preview)
    return <Button size="small" onClick={() => setId(ulid())}>録画ボタンとしてコピー…</Button>;
  return (
    <Stack spacing={0.5} sx={{ p: 1 }} aria-label="録画ボタンのプレビュー">
      {preview.ok ? (
        <>
          <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>録画名：{preview.recordingName}</Typography>
          <Typography variant="caption">
            キャンバスの末尾にローカルの録画ボタンを追加します。対応する名前・表示スクリプトだけをコピーします。原本のボタンID・リンク・キー・録画設定は引き継ぎません。
          </Typography>
          {source.scriptSource?.trim() && (
            <details><summary>コピーするスクリプト</summary><pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 144, overflow: 'auto' }}>{source.scriptSource}</pre></details>
          )}
          <Button size="small" onClick={() => onCreate(preview.layout, id)}>録画ボタンを追加</Button>
        </>
      ) : <Typography variant="body2" color="error">{preview.reason}</Typography>}
      <Button size="small" onClick={() => setId(null)}>キャンセル</Button>
    </Stack>
  );
}
