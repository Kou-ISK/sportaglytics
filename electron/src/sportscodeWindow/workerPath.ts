import { app } from 'electron';
import { join } from 'node:path';

export const getInspectionWorkerPath = (): string => {
  const base = app.getAppPath();
  return base.endsWith('.asar')
    ? join(
        base + '.unpacked',
        'build/electron/src/sportscodeWindow/inspectionWorker.js',
      )
    : join(__dirname, 'inspectionWorker.js');
};
