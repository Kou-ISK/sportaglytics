import { scenarios } from './e2e-scenarios.mjs';
import { runScenarios } from './e2e-scenario-runner.mjs';

const sourcePhases = process.argv.includes('--report-source-phases');
const reportPhases = sourcePhases || process.argv.includes('--report-signed-phases');
const failed = await runScenarios(scenarios, { project: process.cwd(), reportPhases, sourcePhases });
if (failed.length) {
  console.error(`Failed Electron E2E scenarios: ${failed.join(', ')}`);
  process.exitCode = 1;
} else {
  console.log(`All ${scenarios.length} Electron E2E scenarios passed`);
}
