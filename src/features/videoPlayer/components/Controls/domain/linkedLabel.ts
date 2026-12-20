import type { CodeWindowButton } from '../../../../../types/settings/coreTypes';

// Only a projected Label can participate. Missing application order is
// different from a saved false. Never substitute a display fallback.
export function linkedLabel(
  button?: CodeWindowButton,
): { group: string; name: string } | undefined {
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
