import type { CodeWindowButton } from '../../../../../types/settings/coreTypes';

// Native links require a projected Label. Missing application order is
// different from a saved false. Never substitute a display fallback.
export function linkedLabel(
  button?: CodeWindowButton,
  local = false,
): { group: string; name: string } | undefined {
  if (
    local &&
    button?.type === 'label' &&
    !button.nativeOrigin &&
    !button.labelTargetMode &&
    button.name.trim() &&
    typeof button.labelValue === 'string' &&
    button.labelValue.trim()
  )
    return { group: button.name, name: button.labelValue };
  const origin = button?.nativeOrigin;
  if (
    button?.type !== 'label' ||
    origin?.role !== 'label' ||
    origin.applyLabelBeforeDeactivations !== false ||
    origin.sourceTiming !== undefined ||
    origin.secondaryName !== button.name ||
    (button.name !== '' && !button.name.trim()) ||
    !button.labelValue?.trim()
  )
    return;
  return { group: button.name, name: button.labelValue };
}
