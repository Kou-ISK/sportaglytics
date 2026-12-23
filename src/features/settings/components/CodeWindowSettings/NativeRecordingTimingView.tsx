import type { ReactElement } from 'react';
import { Box, Typography } from '@mui/material';
import type { NativeButtonTiming } from '../../../../types/settings/nativeDraft';

function importedSeconds(enabled?: boolean, seconds?: number): string {
  if (enabled === false) return '無効';
  if (enabled === undefined) return '不明';
  return seconds === undefined ? '有効（秒数不明）' : `${seconds} 秒`;
}

export function NativeRecordingTimingView({
  timing,
}: {
  timing: NativeButtonTiming;
}): ReactElement {
  return (
    <Box component="section" aria-label="取り込んだ録画設定" sx={{ mt: 1.5 }}>
      <Typography variant="subtitle2">取り込んだ録画設定</Typography>
      <Box
        component="dl"
        sx={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) minmax(0, auto)',
          columnGap: 1,
          rowGap: 0.25,
          my: 0.5,
          typography: 'body2',
          '& dd': {
            m: 0,
            textAlign: 'right',
            overflowWrap: 'anywhere',
            fontVariantNumeric: 'tabular-nums',
          },
        }}
      >
        <dt>個別の開始前</dt>
        <dd>
          {importedSeconds(timing.customLeadEnabled, timing.customLeadSeconds)}
        </dd>
        <dt>自動終了まで</dt>
        <dd>{importedSeconds(timing.lagEnabled, timing.lagSeconds)}</dd>
        <dt>再押下で延長</dt>
        <dd>
          {timing.lagReactive === undefined
            ? '不明'
            : timing.lagReactive
              ? timing.lagEnabled === false
                ? '自動終了が無効のため適用しない'
                : timing.lagEnabled === true ? '有効' : '適用可否不明'
              : '無効'}
        </dd>
      </Box>
      <Typography variant="caption" color="text.secondary">
        原本から読み取った設定です。コードモードで対応するボタンに適用します。未対応の設定を含むボタンには理由が表示されます。
      </Typography>
    </Box>
  );
}
