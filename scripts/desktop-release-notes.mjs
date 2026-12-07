import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const changelogSection = (changelog, version) => {
  const sections = changelog.split(/^##[ \t]+/m).slice(1);
  for (const section of sections) {
    const boundary = section.indexOf('\n');
    if (boundary === -1) continue;
    const heading = section.slice(0, boundary).trim();
    if (heading === `[${version}]` || heading.startsWith(`[${version}] - `))
      return section.slice(boundary + 1).trim();
  }
  return '';
};

export const desktopReleaseNotes = ({
  includeWindows,
  installerSignatureStatus,
  version,
  changelog = '',
}) => {
  if (typeof includeWindows !== 'boolean')
    throw Error('Expected a boolean Windows release selection');
  let platformNotes =
    'macOS arm64 / Intel 向けです。DMG内のアプリは署名・公証済みで、最終DMGから検査しています。Windows installerはこのReleaseに含みません。';
  if (includeWindows) {
    let signatureNotes;
    switch (installerSignatureStatus) {
      case 'NotSigned':
        signatureNotes = 'Windows installerは未署名です。';
        break;
      case 'Valid':
        signatureNotes = 'Windows installerのAuthenticode署名を検証済みです。';
        break;
      default:
        throw Error('Unsupported Windows installer signature status');
    }
    // The successful installed E2E job is the gate; do not duplicate its count.
    platformNotes = `macOS arm64 / Intel とWindows x64向けです。Macアプリは署名・公証済みで最終DMGから検査しています。Windowsは同じcommitから新規buildし、インストール後の全E2Eと同梱物を検査済みです。${signatureNotes}Windows Nと実カメラは未検証です。`;
  }
  const releaseVersion =
    typeof version === 'string' &&
    /^\d+\.\d+\.\d+(?:-[\w.-]+)?(?:\+[\w.-]+)?$/.test(version)
      ? version
      : undefined;
  const changelogRef = releaseVersion ? `v${releaseVersion}` : 'main';
  const section = releaseVersion && changelogSection(changelog, releaseVersion);
  const changes = section
    ? `## v${releaseVersion} の変更\n\n${section}`
    : `[変更履歴](https://github.com/Kou-ISK/sportaglytics/blob/${changelogRef}/CHANGELOG.md)`;
  return `${platformNotes} GGUFと自動検出用model packは別途必要です。FFmpeg等の対応sourceとbuild manifestは対象OS別のsource archiveに収録しています。\n\n${changes}\n`;
};

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (!['true', 'false'].includes(process.env.INCLUDE_WINDOWS))
    throw Error('Expected INCLUDE_WINDOWS=true or false');
  const includeWindows = process.env.INCLUDE_WINDOWS === 'true';
  const evidence = includeWindows
    ? JSON.parse(await readFile('dist/windows-release.json', 'utf8'))
    : undefined;
  const notes = desktopReleaseNotes({
    includeWindows,
    version: process.env.RELEASE_VERSION,
    changelog: await readFile(new URL('../CHANGELOG.md', import.meta.url), 'utf8'),
    installerSignatureStatus: evidence?.installerSignatureStatus,
  });
  await mkdir('dist', { recursive: true });
  // Keep Japanese text out of shell interpolation and locale-dependent names.
  await writeFile('dist/release-notes.md', notes, 'utf8');
}
