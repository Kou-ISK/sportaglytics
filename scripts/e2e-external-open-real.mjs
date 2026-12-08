import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

// Test only, in the signed/installed app job: ask the actual OS/app instance
// to deliver the file, without claiming a default application or emitting a
// JavaScript replacement event. Caller prepares an isolated app profile and
// only stubs the copy/save dialogues; decoder/writer run in the real app.
export function deliverFixtureToRunningApp(file, profile) {
  assert.ok(file && path.isAbsolute(file));
  assert.ok(profile && path.isAbsolute(profile));
  const exe = process.env.E2E_APP_PATH;
  assert.ok(exe && path.isAbsolute(exe));
  if (process.platform === 'darwin') {
    const bundle = path.resolve(exe, '../../..');
    assert.equal(path.basename(bundle), 'SporTagLytics.app');
    execFileSync('/usr/bin/open', ['-a', bundle, file], { timeout: 15000 });
    return;
  }
  assert.equal(process.platform, 'win32');
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  execFileSync(exe, [`--user-data-dir=${profile}`, file], {
    env,
    timeout: 15000,
    windowsHide: true,
    stdio: 'ignore',
  });
}
