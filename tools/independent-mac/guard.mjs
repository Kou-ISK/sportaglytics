// Rechecked inside each external upgrade adapter, including nested JS scenarios.
import { execFileSync } from 'node:child_process';
import { realpathSync, statSync, readFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { isolation } from './contract.mjs';

export function disposable() {
  const { username: user, uid, homedir: home } = userInfo();
  const query = (cmd, args) =>
    execFileSync(cmd, args, { encoding: 'utf8' }).trim();
  isolation({
    platform: process.platform,
    arch: process.arch,
    model: query('/usr/sbin/sysctl', ['-n', 'hw.model']),
    user,
    uid,
    home,
    actualHome: realpathSync(process.env.HOME),
    groups: query('/usr/bin/id', ['-Gn']).split(/\s+/),
    consoleUid: statSync('/dev/console').uid,
  });
  assert.ok(!process.env.RUNNER_ENVIRONMENT && !process.env.GITHUB_ACTIONS);
  return home;
}
if (import.meta.dirname.endsWith('/adapter')) {
  const root = realpathSync(process.env.RUNNER_TEMP);
  assert.equal(import.meta.dirname, join(root, 'adapter'));
  assert.equal(process.cwd(), join(root, 'source'));
  assert.equal(
    root,
    join(
      disposable(),
      '.sportaglytics-release',
      readFileSync(join(root, 'run-id'), 'utf8'),
    ),
  );
  assert.equal(statSync(root).mode & 0o777, 0o700);
}
