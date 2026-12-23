import { duplicateStartName } from './hooks/freeCanvasDragOperations';
import { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import type {
  ButtonLink,
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../types/settings/coreTypes';
import { inspectNativeLinks } from '../../../../shared/codeWindowScript/nativeLinkEvidence';
import {
  describeLocalLink,
  editableEffects,
  editCodePair,
  inspectorCodes,
  type EditableEffect,
} from './codeWindowLinks';

interface Props {
  layout: CodeWindowLayout;
  button: CodeWindowButton;
  onInspect: (target: CodeWindowButton) => void;
  commit?: (layout: CodeWindowLayout) => boolean;
}

export function CodePairInspector({
  layout,
  button,
  onInspect,
  commit,
}: Props) {
  const [target, setTarget] = useState('');
  const [effect, setEffect] = useState<EditableEffect>('start');
  const [failure, setFailure] = useState('');
  const codes = inspectorCodes(layout);
  const positions = new Map(layout.buttons.map((b, i) => [b, i + 1]));
  const unique = new Map<string, CodeWindowButton | null>();
  for (const b of layout.buttons) unique.set(b.id, unique.has(b.id) ? null : b);
  const editable =
    commit &&
    !layout.nativeDraft?.isReadOnly &&
    codes.get(button.id) === button;
  const related = (layout.buttonLinks ?? []).filter((l) =>
    [l.fromButtonId, l.toButtonId].includes(button.id),
  );
  const native = button.nativeOrigin
    ? inspectNativeLinks(layout).rows.filter(
        (r) => r.from === button || r.to === button,
      )
    : [];
  if (!native.length && !editable && !related.length) return null;
  function change(
    to: CodeWindowButton,
    next: EditableEffect | null,
    link?: ButtonLink,
  ) {
    if (!editable || !commit) return;
    const updated = editCodePair(layout, button, to, next, link);
    const ok = !!updated && commit(updated);
    setFailure(
      ok
        ? ''
        : next === 'start' && duplicateStartName(layout, button.id, to.id)
          ? '同じ行を同時に開始できません。異なるコード名を選んでください。'
          : '変更できません。リンクの組み合わせと記録設定を確認してください。',
    );
    if (ok) setTarget('');
  }
  const options = Object.entries(editableEffects).map(([id, label]) => (
    <MenuItem key={id} value={id}>
      {label}
    </MenuItem>
  ));
  const linked = new Set(
    related.flatMap((l) => [l.fromButtonId, l.toButtonId]),
  );
  const peers = layout.buttons.filter(
    (b) => b !== button && codes.get(b.id) === b && !linked.has(b.id),
  );
  const peer = codes.get(target);
  return (
    <Box component="details" sx={{ mb: 1 }}>
      <summary>リンク設定（{related.length + native.length}）</summary>
      <Stack spacing={1} sx={{ pt: 1 }}>
        {native.map(({ link, from, to, issues }, i) => {
          const other = from === button ? to : from;
          return (
            <Box key={i}>
              <Typography variant="body2">
                原本の保存順 #{link.from} → #{link.to}・保存値 {link.kind}
                （動作未確認・実行不可）
              </Typography>
              {!issues.length &&
                other &&
                other !== button &&
                unique.get(other.id) === other && (
                  <Button size="small" onClick={() => onInspect(other)}>
                    相手を開く・{other.name || '（無題）'} #
                    {other.nativeOrigin?.ref}
                  </Button>
                )}
            </Box>
          );
        })}
        {related.map((link, index) => {
          const from = unique.get(link.fromButtonId);
          const to = unique.get(link.toButtonId);
          if (!from || !to || from === to)
            return (
              <Typography key={index} variant="body2">
                リンクは「ボタンを検索・置換」で確認できます。
              </Typography>
            );
          const other = button === from ? to : from;
          return (
            <Box key={index}>
              <Button size="small" onClick={() => onInspect(other)}>
                {describeLocalLink(link, from, to)}（{positions.get(other)}{' '}
                番へ）
              </Button>
              {editable &&
                button === from &&
                codes.get(to.id) === to &&
                link.type !== 'activate' &&
                link.type !== 'sequence' && (
                  <Stack direction="row" spacing={1}>
                    <TextField
                      select
                      fullWidth
                      size="small"
                      label={'動作・' + positions.get(other) + ' 番'}
                      value={link.type}
                      onChange={(e) =>
                        change(other, e.target.value as EditableEffect, link)
                      }
                    >
                      {options}
                    </TextField>
                    <Button
                      size="small"
                      onClick={() => change(other, null, link)}
                    >
                      解除
                    </Button>
                  </Stack>
                )}
            </Box>
          );
        })}
        {editable && peers.length > 0 && (
          <>
            <Typography variant="caption">
              このコードから別のコードへの操作を追加します。排他は双方向です。
            </Typography>
            <TextField
              select
              size="small"
              label="リンク先コード"
              value={peer && peers.includes(peer) ? target : ''}
              onChange={(e) => {
                setFailure('');
                setTarget(e.target.value);
              }}
            >
              {peers.map((b) => (
                <MenuItem key={b.id} value={b.id}>
                  {positions.get(b)} 番・{b.name || '（無題）'}
                  {b.scriptIdentifier && ' #' + b.scriptIdentifier}
                </MenuItem>
              ))}
            </TextField>
            <Stack direction="row" spacing={1}>
              <TextField
                select
                fullWidth
                size="small"
                label="追加する動作"
                value={effect}
                onChange={(e) => {
                  setFailure('');
                  setEffect(e.target.value as EditableEffect);
                }}
              >
                {options}
              </TextField>
              <Button
                disabled={!peer || !peers.includes(peer)}
                onClick={() => peer && change(peer, effect)}
              >
                追加
              </Button>
            </Stack>
          </>
        )}
        {failure && <Alert severity="warning">{failure}</Alert>}
      </Stack>
    </Box>
  );
}
