import React from 'react';
import { TextField } from '@mui/material';
import type { WizardFormState } from '../types';

interface BasicInfoStepProps {
  form: WizardFormState;
  errors: Partial<WizardFormState>;
  onChange: (updates: Partial<WizardFormState>) => void;
}

/**
 * Step 1: パッケージ名の入力
 */
export const BasicInfoStep: React.FC<BasicInfoStepProps> = ({
  form,
  errors,
  onChange,
}) => {
  return (
    <TextField
      fullWidth
      label="パッケージ"
      value={form.packageName}
      onChange={(event) => onChange({ packageName: event.target.value })}
      error={!!errors.packageName}
      placeholder="例: 決勝・前半"
      helperText={errors.packageName}
      required
    />
  );
};
