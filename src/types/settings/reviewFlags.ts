import { isFlagName } from '../timeline/reviewFlags';
import { isWorkingShortcut } from './workingShortcut';

export interface FlagBinding {
  name: string;
  key?: string;
}

export interface FlagPreferences {
  enabled: boolean;
  flags: FlagBinding[];
}

export const isFlagKey = (key: unknown): key is string =>
  typeof key === 'string' &&
  isWorkingShortcut({ key, show: true }) &&
  !/^(?:Space|Tab|Escape|Enter|Delete|Backspace|Arrow\w+)$/i.test(
    key.split('+').pop() ?? '',
  );

export function readFlagPreferences(
  value: unknown,
): FlagPreferences | undefined {
  if (
    !value ||
    typeof value !== 'object' ||
    !('enabled' in value) ||
    typeof value.enabled !== 'boolean' ||
    !('flags' in value) ||
    !Array.isArray(value.flags)
  )
    return;
  const names = new Set<string>();
  const flags: FlagBinding[] = [];
  for (const row of value.flags) {
    if (
      !row ||
      typeof row !== 'object' ||
      !isFlagName(row.name) ||
      names.has(row.name) ||
      (row.key !== undefined && !isFlagKey(row.key))
    )
      return;
    names.add(row.name);
    flags.push({ name: row.name, ...(row.key && { key: row.key }) });
  }
  return { enabled: value.enabled, flags };
}
