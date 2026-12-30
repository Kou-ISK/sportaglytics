import { readFile, writeFile, lstat } from 'node:fs/promises';

export function renderCask(version, reports) {
  if (
    !/^\d+\.\d+\.\d+$/.test(version) ||
    !['arm64', 'x64'].every((arch) =>
      /^[a-f0-9]{64}$/.test(reports[arch]?.dmgSha256),
    )
  )
    throw Error('Cask identity');
  return `cask "sportaglytics" do
  arch arm: "arm64", intel: "x64"

  version "${version}"
  sha256 arm: "${reports.arm64.dmgSha256}",
         intel: "${reports.x64.dmgSha256}"

  url "https://github.com/Kou-ISK/sportaglytics/releases/download/v#{version}/SporTagLytics-#{version}-#{arch}.dmg",
      verified: "github.com/Kou-ISK/sportaglytics/"
  name "SporTagLytics"
  desc "Video tagging application for sports analysis"
  homepage "https://github.com/Kou-ISK/sportaglytics"

  livecheck do
    url :url
    strategy :github_releases do |json|
      json.filter_map do |release|
        next if release["draft"] || release["prerelease"]
        version = release["tag_name"]&.match(/^v(\\d+\\.\\d+\\.\\d+)$/)&.[](1)
        next unless version
        names = release.fetch("assets", []).map { |asset| asset["name"] }
        version if %w[arm64 x64].all? { |arch| names.include?("SporTagLytics-#{version}-#{arch}.dmg") }
      end
    end
  end

  app "SporTagLytics.app"

  zap trash: [
    "~/Library/Application Support/sportaglytics",
    "~/Library/Preferences/com.kouisk.sportaglytics.plist",
    "~/Library/Saved Application State/com.kouisk.sportaglytics.savedState",
  ]
end
`;
}

export async function writeVerifiedCask(version, files, checkCurrent) {
  const reports = Object.fromEntries(
    ['arm64', 'x64'].map((arch) => {
      const file = files.find(
        (entry) =>
          entry.name === 'SporTagLytics-' + version + '-' + arch + '.dmg',
      );
      return [arch, { dmgSha256: file.digest.slice(7) }];
    }),
  );
  const path = 'homebrew-tap/Casks/sportaglytics.rb';
  if (
    !(await lstat('homebrew-tap/Casks')).isDirectory() ||
    !(await lstat(path)).isFile()
  )
    throw Error('Cask path');
  const current = await readFile(path, 'utf8');
  const replacement = renderCask(version, reports);
  checkCurrent(current, version, replacement);
  if (current !== replacement) await writeFile(path, replacement);
}
