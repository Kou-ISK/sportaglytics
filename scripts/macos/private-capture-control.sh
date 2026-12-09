#!/bin/bash
set -euo pipefail
test "${RUNNER_ENVIRONMENT:?}" = github-hosted
test "$(uname -m)" = arm64
D="$RUNNER_TEMP/release-unsigned"
mkdir "$D"
node --input-type=module - "$D" <<'JS'
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const dir = process.argv[2];
const config = JSON.parse(readFileSync('electron-builder.json', 'utf8'));
config.directories.output = dir;
config.mac.identity = null;
config.mac.notarize = false;
config.publish = null;
delete config.afterSign;
writeFileSync(join(dir, 'builder.json'), JSON.stringify(config), { flag: 'wx' });
JS
CSC_IDENTITY_AUTO_DISCOVERY=false pnpm exec electron-builder --dir --mac --arm64 --publish never -c "$D/builder.json"
app="$D/mac-arm64/SporTagLytics.app"
test "$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' "$app/Contents/Info.plist")" = "$RELEASE_VERSION"
signature=$(codesign -dv --verbose=2 "$app" 2>&1 || true)
if printf '%s' "$signature" | grep -q 'Authority=Developer ID'; then exit 1; fi
printf '%s' "$signature" | grep -Eq 'Signature=adhoc|code object is not signed'
ditto -c -k --keepParent "$app" "$D/control.zip"
shasum -a 256 "$D/control.zip" | cut -d' ' -f1
for tool in ffmpeg ffprobe; do
  cmp ".cache/media-tools/darwin-arm64/$tool" "$app/Contents/Resources/media-tools/$tool"
done
E2E_APP_PATH="$app/Contents/MacOS/SporTagLytics" RELEASE_CAPTURE_INPUTS=reuse node scripts/e2e-live-capture.mjs
