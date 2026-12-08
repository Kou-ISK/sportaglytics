#!/bin/bash
set -euo pipefail

# This checks the Launch Services list with only synthetic files. It must not
# run from a personal Mac login: registration is part of the isolated fixture.
test "${GITHUB_ACTIONS:-false}" = true
test "$(uname -s)" = Darwin
test "${RUNNER_ENVIRONMENT:-}" = github-hosted
test "$#" -ge 1
MODE="$1"
BASE="${RUNNER_TEMP:?}/stg-open-with-v0280"
PROBE="$BASE/Baseline.app"
REGISTER=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
CHECK="$(cd "$(dirname "$0")" && pwd)/verify-sportscode-open-with.swift"
if [[ "$MODE" == before-install ]]; then
  test "$#" -eq 1
  test ! -e "$BASE"
  mkdir "$BASE"
mkdir -p "$PROBE/Contents/MacOS" "$BASE/Fixture.SCVideo"
touch "$BASE/Fixture.CWcode2SC"
cp /usr/bin/true "$PROBE/Contents/MacOS/baseline"
python3 - "$PROBE/Contents/Info.plist" <<'PY'
import plistlib, sys
doc = lambda extension, package=False: {
    "CFBundleTypeName": extension + " isolated fixture",
    "CFBundleTypeRole": "Editor",
    "CFBundleTypeExtensions": [extension],
    "LSHandlerRank": "Owner",
    **({"LSTypeIsPackage": True} if package else {}),
}
with open(sys.argv[1], 'wb') as f:
    plistlib.dump({
      'CFBundleIdentifier': 'com.kouisk.sportaglytics-open-with-ci-baseline',
      'CFBundleName': 'OpenWithCI baseline',
      'CFBundleExecutable': 'baseline',
      'CFBundlePackageType': 'APPL',
      'CFBundleVersion': '1',
      'CFBundleDocumentTypes': [doc('scvideo',True), doc('cwcode2sc')],
    }, f)
PY
  "$REGISTER" -f "$PROBE"
  for fixture in "$BASE/Fixture.SCVideo" "$BASE/Fixture.CWcode2SC"; do
    swift "$CHECK" "$fixture" "$PROBE"
  done
  echo "Established incumbent for both formats before either signed app is mounted or launched"
elif [[ "$MODE" == after-upgrade ]]; then
  test "$#" -eq 2
  test -f "$PROBE/Contents/Info.plist"
  CANDIDATE="$(cd "$(dirname "$2")" && pwd)/$(basename "$2")"
  test "$CANDIDATE" = "$RUNNER_TEMP/sportaglytics-migration/installed/SporTagLytics.app"
  test -f "$CANDIDATE/Contents/Info.plist"
  "$REGISTER" -f "$CANDIDATE"
  for fixture in "$BASE/Fixture.SCVideo" "$BASE/Fixture.CWcode2SC"; do
    swift "$CHECK" "$fixture" "$PROBE" "$CANDIDATE"
  done
  echo "Both formats list the candidate and still default to the pre-install incumbent"
else
  exit 2
fi
