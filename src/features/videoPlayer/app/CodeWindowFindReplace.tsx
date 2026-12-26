import React, { useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  MenuItem,
  Pagination,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import FindReplaceIcon from '@mui/icons-material/FindReplace';
import { shouldYieldWorkspaceKey } from '../../../hooks/globalHotkeyUtils';
import {
  getKeyboardPlatform,
  usesAppleKeyboard,
} from '../../../utils/platformShortcut';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../types/settings/coreTypes';
import { CODING_PANEL_WINDOW_CREATION_ACTIONS_ID } from './CodingPanelWindowToolbar';
import {
  fields,
  indexCodeWindow,
  replaceButtons,
  searchButtons,
  type SearchField,
} from './codeWindowSearch';

interface Props {
  layout: CodeWindowLayout;
  recording?: boolean;
  onApply: (next: CodeWindowLayout) => boolean;
  inspect: (button: CodeWindowButton) => void;
}
const title = 'ボタンを検索・置換';
const pageSize = 20;
export function CodeWindowFindReplace(props: Props): React.ReactElement | null {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const apple = usesAppleKeyboard(getKeyboardPlatform());
  useEffect(() => {
    setTarget(document.getElementById(CODING_PANEL_WINDOW_CREATION_ACTIONS_ID));
    if (!apple) return;
    const search = (event: KeyboardEvent) => {
      if (
        event.repeat ||
        !event.metaKey ||
        !event.altKey ||
        event.shiftKey ||
        event.ctrlKey ||
        event.code !== 'KeyF' ||
        shouldYieldWorkspaceKey(event) ||
        document.querySelector('dialog[open],[aria-modal="true"],[role="menu"]')
      )
        return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setOpen(true);
    };
    window.addEventListener('keydown', search, true);
    return () => window.removeEventListener('keydown', search, true);
  }, [apple]);
  if (!target) return null;
  return (
    <>
      {createPortal(
        <Tooltip title={title + (apple ? ' (⌥⌘F)' : '')}>
          <IconButton
            size="small"
            aria-label={title}
            onClick={() => setOpen(true)}
          >
            <FindReplaceIcon fontSize="small" />
          </IconButton>
        </Tooltip>,
        target,
      )}
      {open && <SearchDialog {...props} close={() => setOpen(false)} />}
    </>
  );
}
function SearchDialog({
  layout,
  recording,
  onApply,
  inspect,
  close,
}: Props & { close: () => void }) {
  const titleId = useId();
  const fieldId = useId();
  const [field, setField] = useState<SearchField>('all');
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [page, setPage] = useState(1);
  const [approved, setApproved] = useState(false);
  const [preview, setPreview] = useState<{
    source: CodeWindowLayout;
    plan: ReturnType<typeof replaceButtons>;
  } | null>(null);
  const rows = useMemo(() => indexCodeWindow(layout), [layout]);
  const matches = useMemo(
    () => searchButtons(rows, field, query),
    [rows, field, query],
  );
  const current =
    preview?.source === layout && !recording ? preview.plan : null;
  const programEdit =
    !!layout.nativeDraft && (field === 'identifier' || field === 'script');
  const generated =
    current?.ok && !programEdit
      ? current.next.buttons.filter(
          (b, i) => b.scriptSource !== layout.buttons[i].scriptSource,
        )
      : [];
  const canReplace =
    programEdit ||
    field === 'inactive' ||
    field === 'code' ||
    field === 'label' ||
    field === 'group';
  const disabled =
    !!layout.nativeDraft?.isReadOnly ||
    recording ||
    !query.trim() ||
    query === replacement;
  function reset() {
    setPreview(null);
    setApproved(false);
    setPage(1);
  }
  useEffect(() => {
    reset();
  }, [layout, recording]);
  function plan(id?: string) {
    setApproved(false);
    setPreview({
      source: layout,
      plan: replaceButtons(layout, field, query, replacement, id),
    });
  }
  function jump(button: CodeWindowButton) {
    close();
    inspect(button);
  }
  return (
    <Dialog
      open
      onClose={close}
      aria-labelledby={titleId}
      fullWidth
      maxWidth="sm"
    >
      <DialogTitle id={titleId}>{title}</DialogTitle>
      <DialogContent dividers sx={{ overflowWrap: 'anywhere' }}>
        <Stack spacing={1.5}>
          <Stack direction="row" spacing={1}>
            <TextField
              id={fieldId}
              select
              size="small"
              label="検索対象"
              value={field}
              sx={{ minWidth: 128 }}
              onChange={(e) => {
                setField(e.target.value as SearchField);
                reset();
              }}
            >
              {Object.entries(fields).map(([k, v]) => (
                <MenuItem key={k} value={k}>
                  {v}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              fullWidth
              autoFocus
              size="small"
              label="検索する文字"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                reset();
              }}
            />
          </Stack>
          <Typography variant="caption">
            保存値を大文字・小文字を区別して検索します。
            {programEdit
              ? field === 'identifier'
                ? '同じ文書内の対応する名前・出力・ラベルの状態参照も更新します。別の文書や窓からの参照は更新されません。'
                : 'RENAME、RENAME GROUP、SHOW の固定文字を置換できます。命令や参照先は置換できません。'
              : 'コード名、表示専用ボタン名、ラベル値、グループの固定文字を置換できます。'}
          </Typography>
          {canReplace && (
            <Stack direction="row" spacing={1}>
              <TextField
                size="small"
                label="置換後の文字"
                value={replacement}
                onChange={(e) => {
                  setReplacement(e.target.value);
                  reset();
                }}
              />
              <Button
                disabled={disabled || !matches.length}
                onClick={() => plan()}
              >
                すべて確認
              </Button>
            </Stack>
          )}
          {recording && <Alert severity="info">記録中は置換できません。</Alert>}
          {current && !current.ok && (
            <Alert severity="warning">{current.error}</Alert>
          )}
          {current?.ok ? (
            <Box component="section" aria-label="置換の確認">
              <Typography variant="subtitle2">
                {programEdit ? '変更するボタン' : '保存名の変更'}（
                {current.changes.length} 件）
              </Typography>
              {current.changes.map((c) => (
                <Typography
                  key={c.id}
                  variant="body2"
                  sx={{ whiteSpace: 'pre-wrap' }}
                >
                  {c.identifier}・{c.before} → {c.after}
                </Typography>
              ))}
              <Typography variant="subtitle2" sx={{ mt: 1 }}>
                記録開始前の名前（既存の場面は変更しません）
              </Typography>
              {current.recordings.map((r) => (
                <Typography key={r.id} variant="body2">
                  {r.before} → {r.after}
                </Typography>
              ))}
              {programEdit && (
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={approved}
                      onChange={(e) => setApproved(e.target.checked)}
                    />
                  }
                  label="変更内容を確認し、この作業文書だけに反映する"
                />
              )}
              {!!generated.length && (
                <>
                  {generated.map((b) => (
                    <Typography key={b.id} variant="body2">
                      {b.name}・{b.scriptSource}
                    </Typography>
                  ))}
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={approved}
                        onChange={(e) => setApproved(e.target.checked)}
                      />
                    }
                    label="原本のグループを残し、作業コピーに上記の RENAME GROUP を設定する"
                  />
                </>
              )}
              <Button onClick={() => setPreview(null)}>検索結果に戻る</Button>
            </Box>
          ) : (
            <>
              <Typography variant="subtitle2">{matches.length} 件</Typography>
              {matches
                .slice((page - 1) * pageSize, page * pageSize)
                .map(
                  ({ button, number, saved, relations, editable, unique }) => (
                    <Box
                      key={number}
                      sx={{ borderTop: 1, borderColor: 'divider', pt: 1 }}
                    >
                      <Typography variant="body2">
                        {number}・
                        {[saved.group, saved.label ?? button.name]
                          .filter(Boolean)
                          .join(' / ') || '（無題）'}
                        {saved.identifier && '　#' + saved.identifier}
                        {saved.shortcut && '　' + saved.shortcut}
                      </Typography>
                      {saved.script && (
                        <Box component="details">
                          <summary>スクリプト</summary>
                          <Typography
                            variant="body2"
                            sx={{ whiteSpace: 'pre-wrap' }}
                          >
                            {saved.script}
                          </Typography>
                        </Box>
                      )}
                      {relations.map(({ text, target }, i) => (
                        <Box key={i}>
                          <Typography variant="caption">{text}</Typography>
                          {target && (
                            <Button size="small" onClick={() => jump(target)}>
                              参照を開く・{target.name || '（無題）'}
                              {target.scriptIdentifier &&
                                ' #' + target.scriptIdentifier}
                            </Button>
                          )}
                        </Box>
                      ))}
                      <Button
                        size="small"
                        disabled={!unique}
                        onClick={() => jump(button)}
                      >
                        このボタンを開く
                      </Button>
                      {canReplace && (
                        <Button
                          size="small"
                          disabled={
                            disabled ||
                            (programEdit
                              ? !unique || button.type !== 'native'
                              : !editable)
                          }
                          onClick={() => plan(button.id)}
                        >
                          この置換を確認
                        </Button>
                      )}
                    </Box>
                  ),
                )}
              {matches.length > pageSize && (
                <Pagination
                  count={Math.ceil(matches.length / pageSize)}
                  page={page}
                  onChange={(_, v) => setPage(v)}
                />
              )}
            </>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>閉じる</Button>
        {current?.ok && (
          <Button
            variant="contained"
            disabled={(programEdit || !!generated.length) && !approved}
            onClick={() => {
              if (onApply(current.next)) close();
            }}
          >
            置換を適用
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
