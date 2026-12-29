import type { ReportPick } from '../../../../types/ipc/reportPackage';

export const sendReportSelection = (groups: ReportPick[]) =>
  window.electronAPI?.sendReportSelection?.(groups);
