import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import DriveFileRenameOutlineIcon from '@mui/icons-material/DriveFileRenameOutline';
import { createPortal } from 'react-dom';
import {
  BATCH_RENAME_MAX_BYTES,
  parseBatchRenameCsv,
  planBatchRename,
  type BatchRenameTable,
} from '../../../shared/codeWindowScript/batchRename';
import type { CodeWindowLayout } from '../../../types/settings/coreTypes';
import { CODING_PANEL_WINDOW_CREATION_ACTIONS_ID } from './CodingPanelWindowToolbar';

export function CodeWindowBatchRename({
  layout,
  onApply,
}: {
  layout: CodeWindowLayout;
  onApply: (layout: CodeWindowLayout) => boolean;
}): React.ReactElement | null {
  const [open, setOpen] = useState(false);
  const [table, setTable] = useState<BatchRenameTable | null>(null);
  const [preset, setPreset] = useState(0);
  const [readError, setReadError] = useState('');
  const readId = useRef(0);
  const titleId = useId();
  const [target, setTarget] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setTarget(document.getElementById(CODING_PANEL_WINDOW_CREATION_ACTIONS_ID));
    return () => {
      readId.current++;
    };
  }, []);
  const plan = table ? planBatchRename(table, preset, layout.buttons) : null;
  const changes = plan?.ok ? plan.value : [];
  function close() {
    readId.current++;
    setOpen(false);
    setTable(null);
    setPreset(0);
    setReadError('');
  }
  async function read(file: File) {
    const id = ++readId.current;
    setTable(null);
    setPreset(0);
    setReadError('');
    if (file.size > BATCH_RENAME_MAX_BYTES) {
      setReadError('CSVは256 KB以下にしてください。');
      return;
    }
    try {
      const bytes = await file.arrayBuffer();
      if (id !== readId.current) return;
      const result = parseBatchRenameCsv(
        new TextDecoder('utf-8', { fatal: true }).decode(bytes),
      );
      if (result.ok) setTable(result.value);
      else setReadError(result.error);
    } catch {
      if (id === readId.current)
        setReadError(
          'CSVを読み込めませんでした。UTF-8のファイルを選んでください。',
        );
    }
  }
  function apply() {
    if (!changes.length) return;
    const names = new Map(changes.map((change) => [change.id, change.after]));
    if (
      onApply({
        ...layout,
        buttons: layout.buttons.map((button) => {
          const name = names.get(button.id);
          return name === undefined ? button : { ...button, name };
        }),
      })
    )
      close();
    else
      setReadError(
        '変更を適用できませんでした。編集モードでやり直してください。',
      );
  }
  if (!target) return null;
  return (
    <>
      {createPortal(
        <Tooltip title="ボタン名を一括変更">
          <IconButton
            size="small"
            aria-label="ボタン名を一括変更"
            onClick={() => setOpen(true)}
            sx={{ width: 30, height: 30, p: 0.5 }}
          >
            <DriveFileRenameOutlineIcon fontSize="small" />
          </IconButton>
        </Tooltip>,
        target,
      )}
      <Dialog
        open={open}
        onClose={close}
        aria-labelledby={titleId}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle id={titleId}>ボタン名を一括変更</DialogTitle>
        <DialogContent dividers sx={{ display: 'grid', gap: 1.5 }}>
          <Typography variant="body2">
            1列目はボタンID、2列目以降は名前のセットです。1行目にセット名を指定します。
            空欄は変更しません。記録済みの行は変わりません。
          </Typography>
          <Button
            component="label"
            variant="outlined"
            size="small"
            sx={{ justifySelf: 'start' }}
          >
            CSVを選ぶ
            <input
              type="file"
              accept=".csv,text/csv"
              aria-label="ボタン名CSV"
              hidden
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void read(file);
              }}
            />
          </Button>
          {readError && <Alert severity="error">{readError}</Alert>}
          {table && (
            <TextField
              select
              size="small"
              label="名前のセット"
              value={preset}
              onChange={(event) => setPreset(Number(event.target.value))}
            >
              {table.presets.map((name, i) => (
                <MenuItem key={name} value={i}>
                  {name}
                </MenuItem>
              ))}
            </TextField>
          )}
          {plan && !plan.ok && <Alert severity="error">{plan.error}</Alert>}
          {plan?.ok && (
            <Box role="status">
              <Typography variant="body2">{changes.length}件の変更</Typography>
              <Box
                component="ul"
                sx={{
                  m: 0,
                  pl: 2,
                  maxHeight: 185,
                  overflow: 'auto',
                  overflowWrap: 'anywhere',
                }}
              >
                {changes.map(({ id, identifier, before, after }) => (
                  <li key={id}>
                    <Typography variant="body2">
                      {identifier}: {before || '（空欄）'} → {after}
                    </Typography>
                  </li>
                ))}
              </Box>
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={close}>キャンセル</Button>
          <Button
            onClick={apply}
            disabled={!changes.length}
            variant="contained"
          >
            名前を変更
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
