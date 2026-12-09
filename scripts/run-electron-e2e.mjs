import { spawnSync } from 'node:child_process';

// Each scenario owns a temporary profile/package and closes its Electron process.
// Collect failures so one platform-specific regression cannot hide later scenarios.
const scenarios = [
  'synthetic-first-run',
  'ux-review',
  'ux-density',
  'package-safety',
  'timeline-close',
  'sportscode-import',
  'sportscode-native-import',
  'sportscode-native-import --retain-timelines',
  'sportscode-window-inspection',
  'sportscode-window-editable',
  'legacy-external',
  'live-capture',
  'capture-reopen',
  'capture-gaps',
  'unified-open',
  'clip-sync',
  'new-package-audio-sync',
  'multi-clip-playback',
  'playback-buffering',
  'angle-sync-multi',
  'angle-sync-gaps',
  'code-window-menu',
  'native-shortcut-display',
  'code-window-script-names',
  'code-window-batch-rename',
  'window-security',
  'export-menu',
  'export-text-geometry',
  'export-fast',
  'export-progress',
  'timeline-rows',
  'label-mode-removal',
  'paint',
  'tactical-board',
  'paint-export',
  'package-reopen',
  'playlist-open-menu',
  'playlist-references-angles',
  'event-detection',
];
const failed = [];
for (const scenario of scenarios) {
  console.log(`Running Electron E2E: ${scenario}`);
  const [script, ...args] = scenario.split(' ');
  const result = spawnSync(
    process.execPath,
    [`scripts/e2e-${script}.mjs`, ...args],
    {
      stdio: 'inherit',
      env: process.env,
    },
  );
  if (result.error || result.status !== 0) {
    failed.push(scenario);
    console.error(
      `Electron E2E failed: ${scenario} (${result.error?.code ?? result.signal ?? result.status})`,
    );
  }
}
if (failed.length) {
  console.error(`Failed Electron E2E scenarios: ${failed.join(', ')}`);
  process.exitCode = 1;
} else {
  console.log(`All ${scenarios.length} Electron E2E scenarios passed`);
}
