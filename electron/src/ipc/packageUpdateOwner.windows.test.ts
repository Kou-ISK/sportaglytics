import { promisify } from 'node:util';
import { expect, it, vi } from 'vitest';

const count = vi.hoisted(() => ({ launches: 0 }));
vi.mock('node:child_process', async (load) => {
  const original = await load<typeof import('node:child_process')>();
  const execute = promisify(original.execFile);
  const delayed = (
    program: string,
    args: string[],
    options: { timeout: number; windowsHide: boolean },
  ) => {
    count.launches++;
    const input = [...args];
    if (count.launches === 1)
      input[input.length - 1] = 'Start-Sleep -Seconds 7; ' + input.at(-1);
    return execute(program, input, options);
  };
  return {
    ...original,
    execFile: Object.assign(vi.fn(), { [promisify.custom]: delayed }),
  };
});

it.skipIf(process.platform !== 'win32')(
  'uses Windows start ticks after a real first helper exceeds its deadline',
  async () => {
    const { readProcessStartIdentity } = await import('./packageUpdateOwner');
    const { execFile } =
      await vi.importActual<typeof import('node:child_process')>(
        'node:child_process',
      );
    const ticks = await readProcessStartIdentity(process.pid);
    const verified = await promisify(execFile)(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `[System.Diagnostics.Process]::GetProcessById(${process.pid}).StartTime.ToUniversalTime().Ticks`,
      ],
      { timeout: 5000, windowsHide: true },
    );
    expect(ticks).toBe(verified.stdout.trim());
    expect(count.launches).toBe(2);
  },
  20000,
);
