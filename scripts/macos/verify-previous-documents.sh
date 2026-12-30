#!/bin/bash
set -euo pipefail
test "${RUNNER_ENVIRONMENT:?}" = github-hosted
test "$(uname -m)" = arm64
d="$RUNNER_TEMP/release-031"
mkdir "$d" "$d/mount" "$d/baseline"
old=SporTagLytics-0.31.0-arm64.dmg
echo 'START previous-signed-image' >&3
bash scripts/macos/fetch-pinned-upgrade-image.sh 0.31.0 "$d" >&3
hdiutil attach -readonly -nobrowse -mountpoint "$d/mount" "$d/$old" >/dev/null
trap 'hdiutil detach "$d/mount" >/dev/null' EXIT
app="$d/baseline/SporTagLytics.app"
# Exercise a local installation of the published app, as for the 0.27 upgrade.
echo 'STEP previous-install-copy' >&3
ditto "$d/mount/SporTagLytics.app" "$app"
hdiutil detach "$d/mount" >/dev/null
trap - EXIT
echo 'STEP previous-install-identity' >&3
test "$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' "$app/Contents/Info.plist")" = 0.31.0
echo 'STEP previous-signature' >&3
codesign --verify --strict --deep "$app"
echo 'STEP previous-stapled-ticket' >&3
xcrun stapler validate "$app"
echo 'STEP previous-gatekeeper' >&3
spctl --assess --type execute "$app"
echo 'PASS previous-signed-image' >&3
case "${1-}" in
  '') node scripts/e2e-previous-release-documents.mjs --signed-upgrade ;;
  --public-baseline-source)
    node scripts/e2e-previous-release-documents.mjs --public-baseline-source
    node scripts/macos/previous-launcher-control.mjs ;;
  *) exit 2 ;;
esac
