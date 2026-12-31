import {
  editWorkingLink,
  workingEffects,
  type WorkingChoice,
  type WorkingEffect,
} from '../../../../types/settings/workingLinks';
import { isTransitionEffect } from '../../../../types/settings/transitionLabels';
import { duplicateStartName } from './hooks/freeCanvasDragOperations';
import { useRef, useState } from 'react';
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
  inspectorLabels,
  scopedLabel,
  type EditableEffect,
} from './codeWindowLinks';

interface Props {
  layout: CodeWindowLayout;
  button: CodeWindowButton;
  onInspect: (target: CodeWindowButton) => void;
  workingChoices?: ReadonlyMap<number, WorkingChoice>;
  commitWorking?: (layout: CodeWindowLayout) => boolean;
  commit?: (layout: CodeWindowLayout) => boolean;
}

export function CodePairInspector({
  layout,
  button,
  onInspect,
  commit,
  workingChoices,
  commitWorking,
}: Props) {
  const summary = useRef<HTMLElement>(null);
  const [target, setTarget] = useState('');
  const [effect, setEffect] = useState<EditableEffect | undefined>(undefined);
  const [failure, setFailure] = useState('');
  const codes = inspectorCodes(layout);
  const scoped = scopedLabel(button);
  const labels = scoped
    ? new Map<string, CodeWindowButton>()
    : inspectorLabels(layout);
  const positions = new Map(layout.buttons.map((b, i) => [b, i + 1]));
  const unique = new Map<string, CodeWindowButton | null>();
  for (const b of layout.buttons) unique.set(b.id, unique.has(b.id) ? null : b);
  const editable =
    commit &&
    !layout.nativeDraft?.isReadOnly &&
    (codes.get(button.id) === button ||
      (scoped && unique.get(button.id) === button));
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
    if (ok) {
      setTarget('');
      // Removing a link unmounts the control. Adding one clears the
      // selection, disabling Add even when other destinations remain.
      if (next === null || !link)
        summary.current?.focus({ preventScroll: true });
    }
  }
  const options = (labelTarget: boolean) =>
    Object.entries(editableEffects)
      .filter(([id]) =>
        scoped
          ? id === 'exclusive' || id === 'deactivate' || id === 'start'
          : isTransitionEffect(id) === labelTarget,
      )
      .map(([id, label]) => (
        <MenuItem key={id} value={id}>
          {scoped
            ? id === 'exclusive'
              ? 'このコードに付与'
              : id === 'start'
                ? '付与後に起動'
                : '付与して停止'
            : label}
        </MenuItem>
      ));
  const linked = new Set(
    related.flatMap((l) => [l.fromButtonId, l.toButtonId]),
  );
  const peers = layout.buttons.filter(
    (b) =>
      b !== button &&
      (codes.get(b.id) === b || labels.get(b.id) === b) &&
      !linked.has(b.id),
  );
  const peer = codes.get(target) ?? labels.get(target);
  const labelTarget = peer?.type === 'label';
  const selectedEffect = scoped
    ? effect === 'deactivate' || effect === 'start'
      ? effect
      : 'exclusive'
    : effect && labelTarget === isTransitionEffect(effect)
      ? effect
      : labelTarget
        ? 'label-before'
        : 'start';
  return (
    <Box component="details" sx={{ mb: 1 }}>
      <summary ref={summary}>
        リンク設定（{related.length + native.length}）
      </summary>
      <Stack spacing={1} sx={{ pt: 1 }}>
        {native.map(({ link, from, to, issues }, i) => {
          const other = from === button ? to : from;
          const choice = workingChoices?.get(link.ref);
          const selected = layout.workingLinks?.find(
            (l) => l.ref === link.ref,
          )?.effect;
          const update = (value: WorkingEffect) => {
            const next =
              choice && editWorkingLink(layout, link.ref, choice, value);
            setFailure(
              next && commitWorking?.(next)
                ? ''
                : '変更できません。循環、同時に起動・停止する対象、原本との照合を確認してください。',
            );
          };
          return (
            <Box key={i}>
              <Typography variant="body2">
                原本の保存順 #{link.from} → #{link.to}・保存値 {link.kind}
                {choice
                  ? `（原本の解釈・${workingEffects[choice.original]}）`
                  : '（原本の設定は編集できません。動作可否はコードモードで確認してください）'}
              </Typography>
              {choice && commitWorking ? (
                <Box sx={{ mt: 1 }}>
                  <TextField
                    select
                    size="small"
                    fullWidth
                    label={`作業用リンク #${link.ref}`}
                    helperText={`${from?.name} → ${to?.name}。変更は作業用STCWだけに保存されます。`}
                    value={selected ?? choice.original}
                    onChange={(e) => update(e.target.value as WorkingEffect)}
                  >
                    {choice.options.map((value) => (
                      <MenuItem key={value} value={value}>
                        {workingEffects[value]}
                      </MenuItem>
                    ))}
                  </TextField>
                  {selected && (
                    <Button
                      size="small"
                      onClick={() => {
                        update(choice.original);
                        summary.current?.focus();
                      }}
                    >
                      このリンクを原本に戻す
                    </Button>
                  )}
                </Box>
              ) : (
                <Typography variant="caption">
                  作業用の変更には原本照合が必要です。記録中、読み取り専用、未確認の種類、式や特殊な連動を含む場合は変更できません。
                </Typography>
              )}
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
                (!scoped ||
                  link.type === 'exclusive' ||
                  link.type === 'deactivate' ||
                  link.type === 'start') &&
                (codes.get(to.id) === to ||
                  (isTransitionEffect(link.type) &&
                    labels.get(to.id) === to)) &&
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
                      {options(to.type === 'label')}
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
              {scoped
                ? '付与先を指定すると、付与後に別の独立したコードを1つ起動できます。付与できないときは起動しません。'
                : '排他は双方向です。終了時のラベルは、このコードの起動で停止・排他になる1区間に付きます。'}
            </Typography>
            <TextField
              select
              size="small"
              label={scoped ? '付与先コード' : 'リンク先コード / ラベル'}
              value={peer && peers.includes(peer) ? target : ''}
              onChange={(e) => {
                setFailure('');
                setTarget(e.target.value);
              }}
            >
              {peers.map((b) => (
                <MenuItem key={b.id} value={b.id}>
                  {positions.get(b)} 番・{b.name || '（無題）'}
                  {b.type === 'label' && ' / ' + b.labelValue}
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
                value={selectedEffect}
                onChange={(e) => {
                  setFailure('');
                  setEffect(e.target.value as EditableEffect);
                }}
              >
                {options(labelTarget)}
              </TextField>
              <Button
                disabled={!peer || !peers.includes(peer)}
                onClick={() => peer && change(peer, selectedEffect)}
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
