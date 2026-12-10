import type { ReactElement } from 'react';
import {
  Checkbox,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
} from '@mui/material';
import type { SCLabel } from '../../../types/timeline/sportscode';
import { labelKey } from '../../../shared/codeWindowReport/labelRate';
export const labelName = (l: SCLabel): string =>
  l.group ? `${l.group} / ${l.name}` : l.name;
export function ReportLabelPicker({
  title,
  value,
  options,
  change,
}: {
  title: string;
  value: SCLabel[];
  options: Map<string, SCLabel>;
  change: (labels: SCLabel[]) => void;
}): ReactElement {
  const selected = value.map(labelKey);
  const all = new Map([
    ...value.map((l) => [labelKey(l), l] as const),
    ...options,
  ]);
  return (
    <FormControl size="small">
      <InputLabel>{title}</InputLabel>
      <Select
        multiple
        label={title}
        inputProps={{ 'aria-label': title }}
        value={selected}
        renderValue={() => value.map(labelName).join('、')}
        onChange={(e) => {
          if (Array.isArray(e.target.value))
            change(e.target.value.flatMap((key) => all.get(key) ?? []));
        }}
      >
        {[...all].map(([key, l]) => (
          <MenuItem key={key} value={key}>
            <Checkbox checked={selected.includes(key)} size="small" />
            {labelName(l)}
            {options.has(key) ? '' : '（未割当）'}
          </MenuItem>
        ))}
      </Select>
    </FormControl>
  );
}
