import type { ReactElement } from 'react';
import {
  Box,
  Button,
  Chip,
  NativeSelect,
  Stack,
  Typography,
} from '@mui/material';
import {
  MAX_FIND_TERMS,
  type FindTerm,
} from '../../../../../../types/ipc/findDraft';

export interface LabelConditionsProps {
  options: FindTerm[];
  clauses: FindTerm[][];
  onChange: (next: FindTerm[][]) => void;
}

const describe = (term: FindTerm): string =>
  (term.group || 'グループなし') + ' / ' + term.name;

export function LabelConditions({
  options,
  clauses,
  onChange,
}: LabelConditionsProps): ReactElement | null {
  if (!options.length && !clauses.length) return null;
  const count = clauses.flat().length;
  const picker = (index: number): ReactElement => {
    const label =
      index === clauses.length
        ? index
          ? 'OR 条件を追加'
          : 'ラベルで絞り込み'
        : 'AND 条件を追加 ' + (index + 1);
    return (
      <NativeSelect
        value=""
        disabled={count >= MAX_FIND_TERMS || !options.length}
        inputProps={{ 'aria-label': label }}
        sx={{ fontSize: 'body2.fontSize', maxWidth: '100%', width: 180 }}
        onChange={(event) => {
          if (!event.target.value) return;
          const term = options[Number(event.target.value)];
          if (!term) return;
          if (index === clauses.length) onChange([...clauses, [term]]);
          else
            onChange(
              clauses.map((row, i) => (i === index ? [...row, term] : row)),
            );
        }}
      >
        <option value="">{label}</option>
        {options.map((term, i) => (
          <option key={i} value={i}>
            {describe(term)}
          </option>
        ))}
      </NativeSelect>
    );
  };
  return (
    <Box
      role="group"
      aria-label="ラベル条件"
      sx={{
        px: 1,
        py: 0.25,
        maxHeight: '32%',
        overflow: 'auto',
        flexShrink: 0,
      }}
    >
      {clauses.map((row, i) => (
        <Stack
          key={i}
          direction="row"
          alignItems="center"
          flexWrap="wrap"
          gap={0.5}
        >
          {i > 0 && <Typography variant="caption">OR</Typography>}
          {row.map((term, j) => {
            const name = describe(term);
            return (
              <Chip
                key={j}
                size="small"
                label={(j ? 'AND ' : '') + (term.exclude ? 'NOT ' : '') + name}
                title="クリックで含む／除外を切り替え、×で条件を削除"
                aria-label={
                  (term.exclude ? '含むに変更 ' : '除外に変更 ') + name
                }
                onClick={() =>
                  onChange(
                    clauses.map((items, k) =>
                      i !== k
                        ? items
                        : items.map((item, n) =>
                            n !== j
                              ? item
                              : { ...item, exclude: !item.exclude },
                          ),
                    ),
                  )
                }
                onDelete={() =>
                  onChange(
                    clauses
                      .map((items, k) =>
                        i !== k ? items : items.filter((_, n) => j !== n),
                      )
                      .filter((items) => items.length > 0),
                  )
                }
              />
            );
          })}
          {picker(i)}
        </Stack>
      ))}
      {picker(clauses.length)}
      {count > 0 && (
        <Button size="small" onClick={() => onChange([])}>
          ラベル条件をクリア
        </Button>
      )}
      {count >= MAX_FIND_TERMS && (
        <Typography variant="caption">
          条件は最大{MAX_FIND_TERMS}件です
        </Typography>
      )}
    </Box>
  );
}
