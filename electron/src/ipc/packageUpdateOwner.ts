import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const execute = promisify(execFile);

const queryStartIdentity = async (pid: number): Promise<string> => {
  const result =
    process.platform === 'win32'
      ? await execute(
          'powershell.exe',
          [
            '-NoProfile',
            '-NonInteractive',
            '-Command',
            `[System.Diagnostics.Process]::GetProcessById(${pid}).StartTime.ToUniversalTime().Ticks`,
          ],
          { timeout: 5000, windowsHide: true },
        )
      : await execute('/bin/ps', ['-o', 'lstart=', '-p', String(pid)], {
          timeout: 5000,
        });
  const identity = result.stdout.trim();
  if (!identity || (process.platform === 'win32' && !/^[1-9]\d*$/.test(identity)))
    throw new Error('PACKAGE_UPDATE_OWNER_INVALID');
  return identity;
};

let ownWindowsStart: Promise<string> | undefined;

/** A live but reused PID must not keep an interrupted transaction locked. */
export const readProcessStartIdentity = async (pid: number): Promise<string> => {
  if (!Number.isSafeInteger(pid) || pid < 1)
    throw new Error('PACKAGE_UPDATE_OWNER_INVALID');
  // This process cannot outlive its own start time. Other PIDs can be reused
  // between journal reads and must always be checked against the OS.
  if (process.platform !== 'win32' || pid !== process.pid)
    return queryStartIdentity(pid);
  ownWindowsStart ??= queryStartIdentity(pid).catch((error: unknown) => {
    ownWindowsStart = undefined;
    throw error;
  });
  return ownWindowsStart;
};
