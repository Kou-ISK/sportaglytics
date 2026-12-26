import React, { useMemo, useState } from 'react';
import { Button, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { ulid } from 'ulid';
import type {
  CodeWindowButton,
  CodeWindowLayout,
  HotkeyConfig,
} from '../../../types/settings/coreTypes';
import {
  nativePairs,
  previewNativePair,
  pairModes,
  type PairMode,
} from './nativePair';

export function NativePairAction({
  layout,
  source,
  workspaceKeys,
  onCreate,
}: {
  layout: CodeWindowLayout;
  source: CodeWindowButton;
  workspaceKeys?: HotkeyConfig[];
  onCreate: (layout: CodeWindowLayout, id: string) => void;
}): React.ReactElement | null {
  const pairs = useMemo(() => nativePairs(layout, source), [layout, source]);
  const [choice, setChoice] = useState<{
    layout: CodeWindowLayout;
    ref: number;
    mode?: PairMode;
    ids: [string, string, string];
  }>();
  const selection = choice?.layout === layout ? choice : undefined;
  const pair = pairs.find((row) => row.link.ref === selection?.ref);
  const preview = useMemo(
    () =>
      pair &&
      selection?.mode &&
      previewNativePair(
        layout,
        source,
        pair.link,
        selection.ids,
        selection.mode,
        workspaceKeys,
      ),
    [pair, selection, layout, source, workspaceKeys],
  );
  if (!pairs.length) return null;
  return (
    <Stack spacing={1} sx={{ p: 1 }}>
      <TextField
        select
        size="small"
        label="作業用に連動ペアを作る"
        value={pair?.link.ref ?? ''}
        onChange={(e) =>
          setChoice({
            layout,
            ref: Number(e.target.value),
            ids: [ulid(), ulid(), ulid()],
          })
        }
      >
        {pairs.map(({ link, from, to }) => (
          <MenuItem key={link.ref} value={link.ref}>
            #{link.ref}　{from.name} ／ {to.name}
          </MenuItem>
        ))}
      </TextField>
      {pair && selection && (
        <TextField
          select
          size="small"
          label="動作と向き"
          value={selection.mode ?? ''}
          onChange={(e) => {
            const mode = pairModes(pair).find(
              (o) => o.mode === e.target.value,
            )?.mode;
            if (mode) setChoice({ ...selection, mode });
          }}
        >
          {pairModes(pair).map((o) => (
            <MenuItem key={o.mode} value={o.mode}>
              {o.title}
            </MenuItem>
          ))}
        </TextField>
      )}
      {preview && selection && (
        <>
          {'reason' in preview ? (
            <Typography color="error">{preview.reason}</Typography>
          ) : (
            <>
              <Typography variant="body2">
                新しい2ボタンを末尾に追加します。
                {selection.mode === 'exclusive' &&
                  'どちらを押しても相手の記録が終了します。'}
              </Typography>
              {preview.controls.map((c, i) => (
                <Typography key={selection.ids[i]} variant="body2">
                  {c.name}（{c.key}、
                  {selection.mode === 'label-after' && i === 1
                    ? '手動時は通常ラベル'
                    : (selection.mode === 'restrict' ||
                          selection.mode === 'label-stop') &&
                        i === 0
                      ? '対象の記録中のみ'
                      : c.lead === undefined
                        ? '押した位置から'
                        : '開始前 ' + c.lead + ' 秒'}
                  ）
                </Typography>
              ))}
              <Typography variant="caption">
                保存名・グループ・キー・開始前時間を使います。ほかの接続（
                {preview.otherLinks}
                件）やスクリプト、ラベル制限は引き継ぎません。元のリンクは未判定のままです。
              </Typography>
              <Button
                onClick={() => onCreate(preview.layout, selection.ids[0])}
              >
                選んだ動作で2つを追加
              </Button>
            </>
          )}
          <Button onClick={() => setChoice(undefined)}>ペア作成をやめる</Button>
        </>
      )}
    </Stack>
  );
}
