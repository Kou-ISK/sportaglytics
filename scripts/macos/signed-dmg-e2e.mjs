import { createHash } from 'node:crypto';
import { createReadStream, writeSync } from 'node:fs';
import { mkdtemp, readFile, realpath, rm, rmdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { scenarios } from '../e2e-scenarios.mjs';
import { runScenarios } from '../e2e-scenario-runner.mjs';
import { launchObserved } from './launcher-driver.mjs';
import { quitLauncher } from './signed-quit.mjs';
import { imageObservers } from './signed-process-boundary.mjs';
import { runControl, watchRequests } from './signed-startup-evidence.mjs';
import { documentSummary, observeLauncher, readLauncherMain } from './signed-launcher-observer.mjs';
import { finishFirstRun } from '../e2e-document-lifecycle.mjs';
import { getElectronLaunchOptions } from '../e2e-electron-launch.mjs';

export function validateSignedDmgReport(report, { head, version, sha256 }) {
  if (
    !/^[a-f0-9]{40}$/.test(head) ||
    !/^[a-f0-9]{64}$/.test(sha256) ||
    !report ||
    report.schemaVersion !== 1 ||
    report.head !== head ||
    report.version !== version ||
    report.arch !== 'arm64' ||
    report.dmgSha256 !== sha256 ||
    report.notarized !== true ||
    report.stapled !== true ||
    report.gatekeeperAccepted !== true ||
    report.payload?.passed !== true
  ) throw Error('Signed DMG verification report does not match the candidate');
}

const hashFile = async (file) => {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
};

const run = (command, args, options = {}) =>
  execFileSync(command, args, { stdio: 'inherit', ...options });

export async function cleanupSignedDmg({ mount, profile, attached, attachAttempted, launcher }, operations = {}) {
  if (launcher && launcher.exitCode == null && launcher.signalCode == null)
    throw Error('Launcher still active at image cleanup');
  const detach = operations.detach ?? ((path) => run('/usr/bin/hdiutil', ['detach', path]));
  const removeMount = operations.removeMount ?? rmdir;
  const removeProfile = operations.removeProfile ?? ((path) => rm(path, { recursive: true, force: true, maxRetries: 3 }));
  try {
    if (attached) {
      await detach(mount);
    } else if (attachAttempted) {
      // Attach may have mounted before returning an error. Only touch our own mount point.
      try { await detach(mount); } catch { /* rmdir must still prove it is unmounted. */ }
    }
    await removeMount(mount);
  } finally {
    if (profile) await removeProfile(profile);
  }
}

export async function runSignedDmgE2E({ project, version, head, reportPhases = false }) {
  const mark = (phase) => {
    if (reportPhases) writeSync(3, phase + '\n');
  };
  mark('START signed-image-identity');
  if (process.platform !== 'darwin' || process.arch !== 'arm64')
    throw Error('Signed DMG E2E requires a native arm64 macOS runner');
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Invalid release version');
  const dmg = join(project, 'dist', `SporTagLytics-${version}-arm64.dmg`);
  const report = JSON.parse(
    await readFile(join(project, 'dist/mac-verification/final-arm64.json'), 'utf8'),
  );
  const originalHash = await hashFile(dmg);
  validateSignedDmgReport(report, { head, version, sha256: originalHash });

  mark('PASS signed-image-identity');
  await runSignedSessions(async (batch) => {
    if ((await hashFile(dmg)) !== originalHash) throw Error('DMG changed before mount');
    return mountedSession({ project, version, reportPhases, mark, dmg, originalHash, batch });
  });
  console.log(`Signed arm64 application E2E passed for ${version} (${originalHash})`);
}

// Each group starts with a real cold launcher on a freshly verified
// read-only mount of the same DMG. Keep the two reverse cases together,
// and exercise the launcher immediately after expensive paint exports.
// No scenario is retried, skipped or reordered across mounts.
export async function runSignedSessions(runSession) {
  const failed = [];
  let start = 0;
  for (const boundary of ['held-reverse', 'code-window-menu', 'paint-export', null]) {
    const end = boundary === null ? scenarios.length : scenarios.indexOf(boundary);
    if (end <= start) throw Error('Invalid signed session boundary');
    failed.push(...await runSession(scenarios.slice(start, end)));
    start = end;
  }
  if (failed.length) throw Error('Signed application E2E failed: ' + failed.join(', '));
}

async function mountedSession({ project, version, reportPhases, mark, dmg, originalHash, batch }) {
  const previous = process.env.E2E_APP_PATH;
  const began = performance.now();
  const elapsed = phase => mark('CLOCK signed-start ' + phase + ' ms=' + Math.round(performance.now()-began));
  mark('START signed-app-launch');
  const mount = await mkdtemp(join(tmpdir(), 'sportag-signed-dmg-'));
  let profile;
  let attachAttempted = false;
  let attached = false;
  let application;
  let launcher;
  let probe;
  const close = async () => {
    if (!application) return;
    const current=application;
    application=undefined;
    probe?.('active');
    try {
      await quitLauncher(current, profile, mark, probe);
    } catch (error) {
      probe?.('failed');
      throw error;
    }
    return probe?.('closed');
  };
  try {
    profile = await mkdtemp(join(tmpdir(), 'sportag-signed-profile-'));
    attachAttempted = true;
    run('/usr/bin/hdiutil', ['attach', '-readonly', '-nobrowse', '-mountpoint', mount, dmg]);
    attached = true;
    elapsed('attached');
    const executable = await realpath(join(mount, 'SporTagLytics.app/Contents/MacOS/SporTagLytics'));
    if (!executable.startsWith((await realpath(mount)) + sep))
      throw Error('Signed application executable is outside the mounted DMG');
    const profilePath = await realpath(profile);
    process.env.E2E_APP_PATH = executable;
    const { _electron: electron, errors } = await import('playwright');
    application = await launchObserved(electron, getElectronLaunchOptions(profilePath));
    elapsed('launched');
    const child = application.process();
    launcher = child;
    if (!child || !Number.isSafeInteger(child.pid) || child.pid < 1 ||
        !child.spawnargs.includes(`--user-data-dir=${profilePath}`))
      throw Error('Signed application process identity is unavailable');
    const observed = await application.evaluate(({ app }) => ({
      pid: process.pid,
      packaged: app.isPackaged,
      version: app.getVersion(),
      architecture: process.arch,
      executable: app.getPath('exe'),
      userData: app.getPath('userData'),
      sessionData: app.getPath('sessionData'),
    }));
    if (observed.pid !== child.pid || !observed.packaged || observed.version !== version || observed.architecture !== 'arm64' ||
        (await realpath(observed.executable)) !== executable ||
        (await realpath(observed.userData)) !== profilePath ||
        (await realpath(observed.sessionData)) !== profilePath)
      throw Error('Signed application identity or isolated profile does not match');
    // Cold control on this exact mount, with the same deadline as the
    // playlist case. The late scenario is still mandatory, in its own app.
    application.context().setDefaultTimeout(15000);
    if (reportPhases) probe=imageObservers(mount,child.pid,mark,undefined,child);
    const first = await application.firstWindow();
    elapsed('firstWindow');
    const control = await runControl({
      first, mark, close, finish: finishFirstRun, timeoutClass: errors.TimeoutError,
      lastBatch: batch.at(-1) === scenarios.at(-1),
      verifyImage: async () => {
        if ((await hashFile(dmg)) !== originalHash ||
            await realpath(executable) !== executable)
          throw Error('Signed image changed after launcher failure');
      },
      readMain: async () => documentSummary(await application.evaluate(readLauncherMain, first.url())),
      observe: reportPhases ? () => {
        const stop = observeLauncher(application, mark, setTimeout, first);
        const stopRequests = watchRequests(first, mark);
        return () => { stop(); stopRequests(); };
      } : undefined,
    });
    mark('START signed-scenarios');
    const results = await runScenarios(batch, {
      project, reportPhases, afterFailure: () => probe?.('scenarios'),
    });
    const failed = [...control, ...results];
    probe?.('scenarios');
    mark(failed.length ? 'FAIL signed-scenarios' : 'PASS signed-scenarios');
    mark('START signed-image-rehash');
    if ((await hashFile(dmg)) !== originalHash) throw Error('DMG changed during E2E');
    mark('PASS signed-image-rehash');
    return failed;
  } finally {
    if (previous === undefined) delete process.env.E2E_APP_PATH;
    else process.env.E2E_APP_PATH = previous;
    mark('START signed-image-cleanup');
    try {
      await close();
    } finally {
      await cleanupSignedDmg({ mount, profile, attached, attachAttempted, launcher });
    }
    mark('PASS signed-image-cleanup');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await runSignedDmgE2E({
    project: process.cwd(),
    version: process.env.RELEASE_VERSION ?? '',
    head: process.env.EXPECTED_SHA ?? '',
    reportPhases: process.argv.includes('--report-signed-phases'),
  });
}
