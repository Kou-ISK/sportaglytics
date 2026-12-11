import { promisify } from 'node:util';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const query = vi.hoisted(() => vi.fn());
vi.mock('node:child_process', () => ({
  execFile: Object.assign(vi.fn(), { [promisify.custom]: query }),
}));

beforeEach(() => {
  vi.resetModules();
  query.mockReset();
  vi.stubGlobal('process', Object.create(process, { platform: { value: 'win32' } }));
});
afterEach(() => vi.unstubAllGlobals());

it('shares the live owner lookup across concurrent and subsequent migrations', async () => {
  const { readProcessStartIdentity } = await import('./packageUpdateOwner');
  const ticks = '639273584019123456';
  query.mockResolvedValue({ stdout: ticks + '\r\n' });
  expect(await Promise.all([
    readProcessStartIdentity(process.pid), readProcessStartIdentity(process.pid),
  ])).toEqual([ticks, ticks]);
  expect(await readProcessStartIdentity(process.pid)).toBe(ticks);
  expect(query).toHaveBeenCalledTimes(1);
  expect(query).toHaveBeenCalledWith('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-Command',
    `[System.Diagnostics.Process]::GetProcessById(${process.pid}).StartTime.ToUniversalTime().Ticks`,
  ], { timeout: 5000, windowsHide: true });
});

it('propagates lookup errors and invalid output before allowing a later open', async () => {
  const { readProcessStartIdentity } = await import('./packageUpdateOwner');
  query.mockRejectedValueOnce(new Error('timeout'))
    .mockResolvedValueOnce({ stdout: 'invalid\n' })
    .mockResolvedValueOnce({ stdout: '639273584019123456' });
  await expect(readProcessStartIdentity(process.pid)).rejects.toThrow('timeout');
  await expect(readProcessStartIdentity(process.pid)).rejects.toThrow('PACKAGE_UPDATE_OWNER_INVALID');
  await expect(readProcessStartIdentity(process.pid)).resolves.toBe('639273584019123456');
});

it('reads a foreign PID again to detect reuse or loss of access', async () => {
  const { readProcessStartIdentity } = await import('./packageUpdateOwner');
  const other = process.pid + 1;
  query.mockResolvedValueOnce({ stdout: '639273584019123456' })
    .mockResolvedValueOnce({ stdout: '639273588881234567' })
    .mockRejectedValueOnce(new Error('access denied'));
  await expect(readProcessStartIdentity(other)).resolves.toBe('639273584019123456');
  await expect(readProcessStartIdentity(other)).resolves.toBe('639273588881234567');
  await expect(readProcessStartIdentity(other)).rejects.toThrow('access denied');
  await expect(readProcessStartIdentity(0)).rejects.toThrow('PACKAGE_UPDATE_OWNER_INVALID');
  expect(query).toHaveBeenCalledTimes(3);
});

it('shares one retry after a killed local helper and propagates a second failure', async () => {
  const { readProcessStartIdentity } = await import('./packageUpdateOwner');
  const killed = Object.assign(new Error('lookup timed out'), { killed: true, signal: 'SIGTERM' });
  const stopped = new Error('access denied');
  query.mockRejectedValueOnce(killed).mockRejectedValueOnce(stopped);
  const failed = await Promise.allSettled([
    readProcessStartIdentity(process.pid),
    readProcessStartIdentity(process.pid),
  ]);
  expect(failed).toEqual([
    { status: 'rejected', reason: stopped },
    { status: 'rejected', reason: stopped },
  ]);
  expect(query).toHaveBeenCalledTimes(2);
  query.mockRejectedValueOnce(killed);
  await expect(readProcessStartIdentity(process.pid + 1)).rejects.toBe(killed);
  expect(query).toHaveBeenCalledTimes(3);
});
