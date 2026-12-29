import {workingEffects} from '../../../types/settings/workingLinks';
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
  rows,
  profile,
  session,
}: {
  profile?: NativeArchiveProfile;
  rows: NativeLinkEvidence[];
  session?: import('../components/Controls/domain/nativeLinks/direct').Direct['session'];
}): ReactElement | null {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  if (!rows.length) return null;
  const changed=new Map(session?.layout.workingLinks?.map(l=>[l.ref,l.effect]));
  const inferred = new Map(
    session?.edges.map((e) => [JSON.stringify([e.from, e.to]), e.kind]),
  );
  const current = Math.min(page, Math.ceil(rows.length / pageSize) - 1);
  const start = current * pageSize;
  return (
    <Box sx={{ mx: 1.5, maxHeight: '30vh', overflow: 'auto', flexShrink: 0 }}>
      <details
        data-code-diagnostic
        onToggle={(event) => setOpen(event.currentTarget.open)}
      >
        <summary>
          {session ? '純正リンクの推定と制限' : '実行できない純正リンク'}（
          {rows.length}件）
        </summary>
        {open && (
          <>
            <Typography variant="body2">
              {profile && (
                <>
                  文書版{' '}
                  {profile.documentVersion === null
                    ? '不正'
                    : (profile.documentVersion ?? '未確認')}
                  （{profile.payload}、製品バージョンは不明）
                  <br />
                </>
              )}
              矢印はファイル内の参照順です。
              {session
                ? '推定した動作はコードモードだけで使います。記録状態やスクリプトの条件によっては実行できません。'
                : '動作や実行順は未確認のため、両端のクリックとキー操作を無効にしています。'}
            </Typography>
            {rows.length > pageSize && (
              <Stack direction="row" alignItems="center">
                <Button
                  disabled={!current}
                  onClick={() => setPage(current - 1)}
                >
                  前へ
                </Button>
                {start + 1}〜{Math.min(start + pageSize, rows.length)} /{' '}
                {rows.length}
                <Button
                  disabled={start + pageSize >= rows.length}
                  onClick={() => setPage(current + 1)}
                >
                  次へ
                </Button>
              </Stack>
            )}
            <Box
              component="ol"
              start={start + 1}
              sx={{ my: 1, overflowWrap: 'anywhere' }}
            >
              {rows
                .slice(start, start + pageSize)
                .map(({ link, from, to, issues }, index) => (
                  <Typography
                    component="li"
                    variant="body2"
                    key={start + index}
                    data-native-edge={link.ref}
                  >
                    リンク #{link.ref}・種別の保存値 {link.kind}（
                    {!session
                      ? '動作未確認'
                      : from && session.blockedInitiator(from.id)
                        ? '起点を停止中'
                        : changed.has(link.ref) ? '作業用・'+workingEffects[changed.get(link.ref)!] : description(
                            inferred.get(JSON.stringify([from?.id, to?.id])),
                          )}
                    ）{issues.length > 0 && '・' + issues.join('、')}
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

function description(kind: string | undefined) {
  switch (kind) {
    case 'exclusive':
      return '双方向の排他';
    case 'on':
      return '起動';
    case 'off':
      return '停止';
    case 'scope':
      return 'ラベルの付与先を限定';
    case 'mutual-label':
      return 'ラベル同士の付与なし';
    case 'release-label':
      return 'ラベル解除・記録済みの値を保持';
    default:
      return '動作を確認できないため停止';
  }
}
