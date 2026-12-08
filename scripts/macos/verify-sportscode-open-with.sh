#!/bin/bash
set -euo pipefail

# This checks the Launch Services list with only synthetic files. It must not
# run from a personal Mac login: registration is part of the isolated fixture.
test "${GITHUB_ACTIONS:-false}" = true
test "$(uname -s)" = Darwin
test "$#" -eq 1
CANDIDATE="$(cd "$(dirname "$1")" && pwd)/$(basename "$1")"
test -f "$CANDIDATE/Contents/Info.plist"
BASE="$(mktemp -d "${RUNNER_TEMP:?}/stg-open-with.XXXXXX")"
PROBE="$BASE/Baseline.app"
REGISTER=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
cleanup() {
  "$REGISTER" -u "$CANDIDATE" >/dev/null 2>&1 || :
  "$REGISTER" -u "$PROBE" >/dev/null 2>&1 || :
  rm -rf -- "$BASE"
}
trap cleanup EXIT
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
CHECK="$(cd "$(dirname "$0")" && pwd)/verify-sportscode-open-with.swift"
for fixture in "$BASE/Fixture.SCVideo" "$BASE/Fixture.CWcode2SC"; do
  swift "$CHECK" "$fixture" "$PROBE"
done
"$REGISTER" -f "$CANDIDATE"
for fixture in "$BASE/Fixture.SCVideo" "$BASE/Fixture.CWcode2SC"; do
  swift "$CHECK" "$fixture" "$PROBE" "$CANDIDATE"
done
