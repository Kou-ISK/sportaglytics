import type { ReactElement } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import type { ParsedSportscodeXml } from './domain/parseSportscodeXml';

import type { NativeSportscodeSelection } from '../../../../../shared/timeline/sportscodeImport';

export interface SportscodeImportViewProps {
  open: boolean;
  busy: boolean;
  error: string;
  xmlName: string;
  videoName: string;
  name: string;
  offset: string;
  fixedTimelineTimes?: boolean;
  legacyDuration?: number;
  confirmed: boolean;
  preview: ParsedSportscodeXml | null;
  native?: NativeSportscodeSelection | null;
  availableTimelines?: string[];
  retainTimelines?: boolean;
  onRetainTimelinesChange?: (value: boolean) => void;
  canImport: boolean;
  onSelectBundle: () => void;
  onSelectXml: () => void;
  onSelectVideo: () => void;
  onNameChange: (value: string) => void;
  onOffsetChange: (value: string) => void;
  onConfirm: (value: boolean) => void;
  onImport: () => void;
  onClose: () => void;
}
export const SportscodeImportView = (
  props: SportscodeImportViewProps,
): ReactElement => (
  <Dialog
    open={props.open}
    onClose={props.busy ? undefined : props.onClose}
    maxWidth="sm"
    fullWidth
    aria-labelledby="sportscode-import-title"
  >
    <DialogTitle id="sportscode-import-title">
      {props.native
        ? 'Sportscodeパッケージから新しいプロジェクト'
        : 'Sportscodeのタイムラインから新しいプロジェクト'}
    </DialogTitle>
    <DialogContent>
      <Stack spacing={1.5} sx={{ pt: 1.5 }}>
        <Typography variant="body2">
          {props.native
            ? 'パッケージ内の映像とタイムラインを新しい.stpkgにコピーします。元ファイルは変更しません。'
            : 'Sportscodeパッケージ、またはタイムラインファイル（.xml / .TLCodes / .SCTimeline）を新しい.stpkgにコピーします。元ファイルは変更しません。'}
        </Typography>
        <Button
          variant="outlined"
          disabled={props.busy}
          onClick={props.onSelectBundle}
        >
          Sportscodeパッケージを選択
        </Button>
        {!props.native && (
          <>
            <Button
              variant="outlined"
              disabled={props.busy}
              onClick={props.onSelectXml}
            >
              タイムラインファイルを選択
            </Button>
            <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
              {props.xmlName || 'タイムライン未選択'}
            </Typography>
            <Button
              variant="outlined"
              disabled={props.busy}
              onClick={props.onSelectVideo}
            >
              対応する映像を選択
            </Button>
          </>
        )}
        <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
          {props.videoName || '映像未選択'}
        </Typography>
        <TextField
          size="small"
          label="新しいプロジェクト名"
          value={props.name}
          disabled={props.busy}
          onChange={(event) => props.onNameChange(event.target.value)}
        />
        {!props.native && !props.fixedTimelineTimes && (
          <TextField
            size="small"
            label="XML時刻に加える秒数"
            type="number"
            value={props.offset}
            disabled={props.busy}
            onChange={(event) => props.onOffsetChange(event.target.value)}
            helperText="同じ開始位置なら0。開始日時や前後半を推測して補正しません。"
            slotProps={{ htmlInput: { step: 'any' } }}
          />
        )}
        {props.legacyDuration !== undefined && (
          <Typography variant="body2">
            元映像の記録尺: {props.legacyDuration.toFixed(2)}秒
          </Typography>
        )}
        {props.native && (
          <Typography role="status" variant="body2">
            {props.native.timelineName} · {props.native.rows}行 /{' '}
            {props.native.clips}場面
          </Typography>
        )}
        {props.availableTimelines && (
          <FormControlLabel
            control={
              <Checkbox
                checked={props.retainTimelines ?? false}
                disabled={props.busy}
                onChange={(event) =>
                  props.onRetainTimelinesChange?.(event.target.checked)
                }
              />
            }
            label={`すべてのタイムライン（${props.availableTimelines.length}件）を切り替えられる形式で保持する（旧版では開けません）`}
          />
        )}
        {props.native?.sourceAudioMuted && (
          <Alert severity="warning">
            元のミュート設定は引き継げません。映像に音声がある場合は、コピー先で再生されます。
            {Boolean(props.native.mutedAngleNames?.length) && (
              <>
                {' '}
                元でミュートされているアングル：
                {props.native.mutedAngleNames?.join('、')}
              </>
            )}
          </Alert>
        )}
        {props.preview && (
          <Typography role="status" variant="body2">
            {props.preview.document.rows.length}行 /{' '}
            {props.preview.document.instances.length}場面
            {props.preview.document.instances.length
              ? ` · ${props.preview.document.instances.reduce((time, item) => Math.min(time, item.startTime), Infinity)}〜${props.preview.document.instances.reduce((time, item) => Math.max(time, item.endTime), 0)}秒`
              : ''}
          </Typography>
        )}
        {props.preview?.warnings.map((warning) => (
          <Alert key={warning} severity="warning">
            {warning}
          </Alert>
        ))}
        <FormControlLabel
          control={
            <Checkbox
              checked={props.confirmed}
              disabled={
                props.busy ||
                (!props.preview && !props.native) ||
                !props.videoName
              }
              onChange={(event) => props.onConfirm(event.target.checked)}
            />
          }
          label={
            props.native?.sourceAudioMuted
              ? '音声が再生される可能性を確認しました'
              : props.native
                ? 'コピーする映像とタイムラインを確認しました'
                : props.fixedTimelineTimes
                  ? '対応する元映像と読み込めない項目を確認しました'
                  : '選んだ映像と秒数補正、読み込めない項目を確認しました'
          }
        />
        {props.busy && (
          <Typography role="status" variant="body2">
            映像をコピーし、時刻とプロジェクトを検証しています…
          </Typography>
        )}
      </Stack>
    </DialogContent>
    {props.error && (
      <Alert severity="error" sx={{ mx: 3, mt: 1 }}>
        {props.error} 元ファイルは変更していません。
      </Alert>
    )}
    <DialogActions>
      <Button disabled={props.busy} onClick={props.onClose}>
        キャンセル
      </Button>
      <Button
        variant="contained"
        disabled={!props.canImport}
        onClick={props.onImport}
      >
        保存先を選んで作成
      </Button>
    </DialogActions>
  </Dialog>
);
