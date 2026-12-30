import { renderCask } from './verified-cask.mjs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
const { version } = JSON.parse(await readFile('package.json', 'utf8'));
if (!/^\d+\.\d+\.\d+$/.test(version)) throw Error('Invalid release version');
const reports = {};
for (const arch of ['arm64', 'x64']) {
  const report = JSON.parse(
    await readFile(`dist/mac-verification/final-${arch}.json`, 'utf8'),
  );
  if (
    report.version !== version ||
    report.arch !== arch ||
    !report.gatekeeperAccepted ||
    !report.notarized ||
    !report.stapled ||
    !/^[a-f0-9]{64}$/.test(report.dmgSha256)
  )
    throw Error('Invalid final DMG verification report');
  reports[arch] = report;
}
await mkdir('homebrew-tap/Casks', { recursive: true });
await writeFile(
  'homebrew-tap/Casks/sportaglytics.rb',
  renderCask(version, reports),
);
