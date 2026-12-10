#!/bin/bash
set -euo pipefail
test "${RUNNER_ENVIRONMENT:?}" = github-hosted
test "$(uname -m)" = arm64
D="$RUNNER_TEMP/release-upgrade"
mkdir "$D" "$D/installed" "$D/replacement" "$D/mount"
# Only fixed phase names and results leave this job. Command output stays local.
check() {
  local phase="$1"
  shift
  printf 'START %s\n' "$phase" >&3
  "$@"
  printf 'PASS %s\n' "$phase" >&3
}
old=SporTagLytics-0.27.0-arm64.dmg
printf 'START baseline-download-and-hash\n' >&3
curl --fail --location --silent --show-error --proto '=https' --proto-redir '=https' \
  "https://github.com/Kou-ISK/sportaglytics/releases/download/v0.27.0/$old" -o "$D/$old"
printf '%s  %s\n' 2c5fedd83a0b9866b9ddf591b2ca7793b14e544a0ad1ae5742ddc79108f14ba3 "$D/$old" | shasum -a 256 -c -
printf 'PASS baseline-download-and-hash\nSTART candidate-image-identity\n' >&3
# Verify the exact image that passed the signed E2E, before copying its app.
node --input-type=module <<'JS'
import { readFile } from 'node:fs/promises';
import { sha256 } from './scripts/macos/capture-fixtures.mjs';
import { validateSignedDmgReport } from './scripts/macos/signed-dmg-e2e.mjs';
const version = process.env.RELEASE_VERSION;
validateSignedDmgReport(JSON.parse(await readFile('dist/mac-verification/final-arm64.json','utf8')), {
  version, head: process.env.EXPECTED_SHA, sha256: await sha256(`dist/SporTagLytics-${version}-arm64.dmg`)
});
JS
printf 'PASS candidate-image-identity\n' >&3
stage() {
  local image="$1" destination="$2" version="$3"
  local app="$destination/SporTagLytics.app"
  hdiutil attach -readonly -nobrowse -mountpoint "$D/mount" "$image" >/dev/null
  trap 'hdiutil detach "$D/mount" >/dev/null' EXIT
  ditto "$D/mount/SporTagLytics.app" "$app"
  hdiutil detach "$D/mount" >/dev/null
  trap - EXIT
  test "$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' "$app/Contents/Info.plist")" = "$version"
  codesign --verify --deep --strict "$app"
  xcrun stapler validate "$app"
  spctl --assess --type execute "$app"
}
check baseline-stage stage "$D/$old" "$D/installed" 0.27.0
check replacement-stage stage "dist/SporTagLytics-$RELEASE_VERSION-arm64.dmg" "$D/replacement" "$RELEASE_VERSION"
check verified-media node scripts/macos/verify-upgrade-media.mjs
check isolated-document-upgrade node scripts/e2e-synthetic-first-run.mjs --release-upgrade --report-upgrade-phases
# Check #435 on the installed signed replacement as well as in ordinary Mac CI.
export E2E_APP_PATH="$D/installed/SporTagLytics.app/Contents/MacOS/SporTagLytics"
check first-paint node scripts/e2e-new-package-audio-sync.mjs --report-upgrade-audio-phases --delay-first-paint
check decoder-start node scripts/e2e-new-package-audio-sync.mjs --report-upgrade-audio-phases --delay-decoder-start
check combined-delay node scripts/e2e-new-package-audio-sync.mjs --report-upgrade-audio-phases --delay-first-paint --delay-secondary-start
