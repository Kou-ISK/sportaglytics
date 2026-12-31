// PR only, after the pinned public 0.31.0 installation passed signature,
// stapling and Gatekeeper checks. No signing credentials or release output.
import { _electron as electron } from 'playwright';
import { mountedControls } from './previous-mounted-control.mjs';
import { once } from 'node:events';
import { writeSync } from 'node:fs';
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { getElectronLaunchOptions } from '../e2e-electron-launch.mjs';
import { finishFirstRun } from '../e2e-document-lifecycle.mjs';
import { launchObserved, observeDriver } from './launcher-driver.mjs';
import { finishDesktop } from './signed-process-boundary.mjs';
import {
  armLauncherQuit,
  quitLauncher,
  verifyQuitTrace,
} from './signed-quit.mjs';

const mark = (line) => writeSync(3, line + '\n');

async function compare(scheduled, mount) {
  if (
    process.env.RUNNER_ENVIRONMENT !== 'github-hosted' ||
    process.platform !== 'darwin' ||
    process.arch !== 'arm64'
  )
    throw Error('Expected hosted Mac');
  const root = await realpath(process.env.RUNNER_TEMP);
  const executable = join(
    mount ?? join(root, 'release-031/baseline'),
    'SporTagLytics.app/Contents/MacOS/SporTagLytics',
  );
  if ((await realpath(executable)) !== executable)
    throw Error('Unexpected executable');
  const profile = await mkdtemp(join(root, 'launcher-public-'));
  let child;
  try {
    process.env.E2E_APP_PATH = executable;
    const started = performance.now();
    const app = await launchObserved(
      electron,
      getElectronLaunchOptions(profile),
    );
    // The Playwright dispatcher no longer exists once close has completed.
    // Keep the child handle while it is still safe to retrieve it.
    child = app.process();
    const valid = await app.evaluate(
      ({ app }, { executable, profile }) =>
        app.isPackaged &&
        app.getVersion() === '0.31.0' &&
        app.getPath('exe') === executable &&
        app.getPath('userData') === profile &&
        app.getPath('sessionData') === profile,
      { executable, profile },
    );
    if (!valid) throw Error('Unexpected application or profile');
    app.context().setDefaultTimeout(15000);
    await finishFirstRun(await app.firstWindow(), () => {});
    mark(
      'CLOCK previous-launcher ready ms=' +
        Math.round(performance.now() - started),
    );
    if (!scheduled) return await quitLauncher(app, profile, mark);
    let stop = () => 'unknown';
    const file = join(profile, 'scheduled.trace');
    try {
      await finishDesktop(
        app,
        async () => {
          const response = await app.evaluate(armLauncherQuit, file);
          if (response?.armed !== true) throw Error('Not armed');
          stop = observeDriver(app, mark, response.port);
          const closed = once(app, 'close');
          await Promise.all([
            closed,
            app.evaluate(({ app }) => {
              setTimeout(() => app.quit(), 0);
            }),
          ]);
        },
        mark,
      );
      if (!verifyQuitTrace(await readFile(file, 'utf8'), mark))
        throw Error('Bad trace');
    } catch (error) {
      // Only the retired control can reproduce this specific failure.
      // The new driver path and all mandatory release checks still throw.
      if (
        error.message !== 'Desktop shutdown timed out' ||
        !child.killed ||
        !verifyQuitTrace(await readFile(file, 'utf8'), mark)
      )
        throw error;
      return 'REPRODUCED';
    } finally {
      mark('CLOCK signed-driver end state=' + stop());
    }
  } finally {
    mark('START previous-launcher-cleanup');
    if (child && child.exitCode == null && child.signalCode == null) {
      const exited = once(child, 'exit');
      if (!child.killed) child.kill('SIGKILL');
      await exited;
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
    mark('PASS previous-launcher-cleanup');
  }
}

for (const mode of ['scheduled', 'driver']) {
  mark('START previous-launcher-' + mode);
  try {
    const result = await compare(mode === 'scheduled');
    mark((result ?? 'PASS') + ' previous-launcher-' + mode);
  } catch {
    mark('FAIL previous-launcher-' + mode);
    process.exitCode = 1;
  }
}

// One Node driver, four fresh mounts and profiles. No scenario workload
// between sessions. Leave the installed copy and the release CI unchanged.
if (!process.exitCode) {
  await mountedControls(
    await realpath(process.env.RUNNER_TEMP),
    (mount) => compare(false, mount),
    mark,
  );
}
