import { spawnSync } from 'node:child_process';
import { writeSync } from 'node:fs';
import { scenarios } from './e2e-scenarios.mjs';
import { lastAudioCheckpoint } from './macos/audio-correction-report.mjs';

const sourcePhases = process.argv.includes('--report-source-phases');
const reportPhases = sourcePhases || process.argv.includes('--report-signed-phases');
const phaseLabel = sourcePhases ? 'source-scenario' : 'scenario';
const mark = (phase, scenario) => {
  if (reportPhases) writeSync(3, `${phase} ${phaseLabel} ${scenario}\n`);
};

// Each scenario owns a temporary profile/package and closes its Electron process.
// Collect failures so one platform-specific regression cannot hide later scenarios.
const failed = [];
for (const scenario of scenarios) {
  mark('START', scenario);
  console.log(`Running Electron E2E: ${scenario}`);
  const [script, ...args] = scenario.split(' ');
  const observeAudio = reportPhases && scenario === 'new-package-audio-sync';
  if (observeAudio) args.push('--report-upgrade-audio-phases');
  const result = spawnSync(
    process.execPath,
    [`scripts/e2e-${script}.mjs`, ...args],
    {
      stdio: observeAudio ? ['inherit', 'inherit', 'inherit', 'pipe'] : 'inherit',
      env: process.env,
    },
  );
  if (result.error || result.status !== 0) {
    const audioPhase = observeAudio && lastAudioCheckpoint(result.output?.[3]);
    if (audioPhase) writeSync(3, `LAST ${phaseLabel} audio-${audioPhase}\n`);
    mark('FAIL', scenario);
    failed.push(scenario);
    console.error(
      `Electron E2E failed: ${scenario} (${result.error?.code ?? result.signal ?? result.status})`,
    );
  } else {
    mark('PASS', scenario);
  }
}
if (failed.length) {
  console.error(`Failed Electron E2E scenarios: ${failed.join(', ')}`);
  process.exitCode = 1;
} else {
  console.log(`All ${scenarios.length} Electron E2E scenarios passed`);
}
