import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const execute = promisify(execFile);
assert.equal(process.platform, 'win32');
const pid = process.pid;
const queries = {
  cmdlet: `(Get-Process -Id ${pid} -ErrorAction Stop).StartTime.ToUniversalTime().Ticks`,
  dotnet: `[System.Diagnostics.Process]::GetProcessById(${pid}).StartTime.ToUniversalTime().Ticks`,
};
let identity;
for (const kind of ['cmdlet', 'dotnet', 'dotnet', 'cmdlet']) {
  const begin = performance.now();
  try {
    const { stdout } = await execute('powershell.exe',
      ['-NoProfile','-NonInteractive','-Command',queries[kind]],
      { timeout: 5000, windowsHide: true });
    const observed = stdout.trim();
    assert.match(observed, /^\d+$/);
    identity ??= observed;
    assert.equal(observed, identity);
    console.log(JSON.stringify({ kind, elapsedMs: Math.round(performance.now() - begin), sameIdentity: true }));
  } catch (error) {
    console.log(JSON.stringify({ kind, elapsedMs: Math.round(performance.now() - begin), code: error.code, signal: error.signal, killed: error.killed }));
    process.exitCode = 1;
  }
}
