import type React from 'react';
import type { CodeWindowButton } from '../../../../types/settings/coreTypes';

export type LabelGroup = { groupName: string; options: string[] };

export interface ButtonBasicTabProps {
  button: CodeWindowButton;
  availableActions: string[];
  availableLabelGroups: LabelGroup[];
  currentLabelGroup?: LabelGroup;
  shortcutIssue?: string;
  linked?: boolean;
  nameInputRef: React.RefObject<HTMLInputElement | null>;
  onUpdate?: (button: CodeWindowButton) => void;
  onChange: (field: keyof CodeWindowButton, value: unknown) => void;
  onInsertPlaceholder: (placeholder: string) => void;
  onNumberChange: (
    field: keyof CodeWindowButton,
    value: string,
    min: number,
    max: number,
  ) => void;
}
