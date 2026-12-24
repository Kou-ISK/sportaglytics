import type { NativeArchiveProfile } from '../../../types/settings/nativeArchiveProfile';
import { useState } from 'react';
import type { ReactElement } from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import type { NativeLinkEvidence } from '../../../shared/codeWindowScript/nativeLinkEvidence';
import type { CodeWindowButton } from '../../../types/settings/coreTypes';

const pageSize = 24;

function endpoint(ref: number, button?: CodeWindowButton): string {
  if (!button) return '#' + ref + '（特定不可）';
  const flag = button.nativeOrigin?.applyLabelBeforeDeactivations;
  const order = flag === undefined ? '未記載' : flag ? 'オン' : 'オフ';
  return `#${ref} ${button.name || '名称なし'}（ID ${button.id}、停止前にラベルを適用 ${order}、保存種別 ${button.nativeOrigin?.kind ?? '不明'}、キー ${button.nativeOrigin?.shortcut?.keys || '—'}）`;
}

export function NativeLinkEvidenceView({
  rows, profile,
}: {
  profile?: NativeArchiveProfile;
  rows: NativeLinkEvidence[];
}): ReactElement | null {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  if (!rows.length) return null;
  const current = Math.min(page, Math.ceil(rows.length / pageSize) - 1);
  const start = current * pageSize;
  return (
    <Box sx={{ mx: 1.5, maxHeight: '30vh', overflow: 'auto', flexShrink: 0 }}>
      <details data-code-diagnostic onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>実行できない純正リンク（{rows.length}件）</summary>
      {open && (
        <>
          <Typography variant="body2">
            {profile && <>文書版 {profile.documentVersion === null ? '不正' : profile.documentVersion ?? '未確認'}
              （{profile.payload}、製品バージョンは不明）<br /></>}
            矢印はファイル内の参照順です。動作や実行順は未確認のため、両端のクリックとキー操作を無効にしています。
          </Typography>
          {rows.length > pageSize && (
            <Stack direction="row" alignItems="center">
              <Button disabled={!current} onClick={() => setPage(current - 1)}>前へ</Button>
              {start + 1}〜{Math.min(start + pageSize, rows.length)} / {rows.length}
              <Button disabled={start + pageSize >= rows.length} onClick={() => setPage(current + 1)}>次へ</Button>
            </Stack>
          )}
          <Box component="ol" start={start + 1} sx={{ my: 1, overflowWrap: 'anywhere' }}>
            {rows.slice(start, start + pageSize).map(({ link, from, to, issues }, index) => (
              <Typography component="li" variant="body2" key={start + index}
                data-native-edge={link.ref}>
                リンク #{link.ref}・種別の保存値 {link.kind}（動作未確認）
                {issues.length > 0 && '・' + issues.join('、')}
                <br />
                {endpoint(link.from, from)} → {endpoint(link.to, to)}
              </Typography>
            ))}
          </Box>
        </>
      )}
      </details>
    </Box>
  );
}
