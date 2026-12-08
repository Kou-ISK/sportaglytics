#!/bin/bash
set -euo pipefail
test "${GITHUB_ACTIONS:-false}" = true
test "${RUNNER_ENVIRONMENT:-}" = github-hosted
test "$(uname -s)" = Darwin
root="${RUNNER_TEMP:?}/stg-finder-registration-probe"
test ! -e "$root"
mkdir -p "$root"/{probe/Baseline.app/Contents/MacOS,installed,mount,download}
base="$root/probe/Baseline.app"
reg=/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister
app_pid=''
cleanup() {
  if [[ -n "$app_pid" ]] && kill -0 "$app_pid" 2>/dev/null; then kill -TERM "$app_pid" || true; fi
  hdiutil detach "$root/mount" >/dev/null 2>&1 || true
}
trap cleanup EXIT
mkdir "$root/probe/Probe.SCVideo"
touch "$root/probe/Probe.CWcode2SC"
cp /usr/bin/true "$base/Contents/MacOS/baseline"
python3 - "$base/Contents/Info.plist" <<'PYPLIST'
import plistlib,sys
def doc(ext,package=False):
    return {"CFBundleTypeName": ext+" isolated baseline", "CFBundleTypeRole":"Editor",
            "CFBundleTypeExtensions":[ext], "LSHandlerRank":"Owner",
            **({"LSTypeIsPackage":True} if package else {})}
with open(sys.argv[1],"wb") as f:
    plistlib.dump(dict(CFBundleIdentifier='com.kouisk.sportaglytics-open-with-ci-baseline',
                       CFBundleName='OpenWithCI baseline', CFBundleExecutable='baseline',
                       CFBundlePackageType='APPL', CFBundleVersion='1',
                       CFBundleDocumentTypes=[doc('scvideo',True),doc('cwcode2sc')]),f)
PYPLIST
here="$(cd "$(dirname "$0")" && pwd)"
swiftc "$here/probe.swift" -o "$root/observe"
observe() { "$root/observe" "$root/probe" "$1"; }
"$reg" -f "$base"
sleep 2
observe baseline
for ver in 0.27.0 0.28.0; do
  dest="$root/installed/SporTagLytics.app"
  if [[ $ver = 0.27.0 ]]; then
    gh release download v0.27.0 --repo Kou-ISK/sportaglytics --pattern 'SporTagLytics-0.27.0-arm64.dmg' --dir "$root/download"
    sum=2c5fedd83a0b9866b9ddf591b2ca7793b14e544a0ad1ae5742ddc79108f14ba3
  else
    [[ -d "$dest" ]]
    "$reg" -u "$dest"
    mv "$dest" "$root/retired.bundle-preserved"
    observe retired-old
    gh run download 48031575431 --repo Kou-ISK/sportaglytics --name macos-0.28.0-f3d1b43589f4a607c664568d6fd26e72b3f67e21 --dir "$root/download"
    sum=534d051fdb91465d9c35d312e0e27c049b18ac120de9189ef89d021855b4e491
  fi
  dmg="$root/download/SporTagLytics-$ver-arm64.dmg"
  printf '%s  %s\n' "$sum" "$dmg" | shasum -a 256 -c -
  hdiutil attach -readonly -nobrowse -mountpoint "$root/mount" "$dmg" >/dev/null
  observe "$ver mounted"
  /usr/bin/ditto "$root/mount/SporTagLytics.app" "$dest"
  hdiutil detach "$root/mount" >/dev/null
  observe "$ver copied before registration"
  test "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$dest/Contents/Info.plist")" = "$ver"
  codesign --verify --deep --strict "$dest"
  /usr/bin/xcrun stapler validate "$dest"
  /usr/sbin/spctl --assess --type execute -vv "$dest"
  observe "$ver after signature verification"
  "$reg" -f "$dest"
  sleep 3
  observe "$ver after explicit registration"
  if [[ $ver = 0.28.0 ]]; then
    test -n "$root" && test -d "$root/installed"
    exe="$dest/Contents/MacOS/SporTagLytics"
    test -x "$exe"
    "$exe" --user-data-dir="$root/isolated-profile" --mute-audio >"$root/app.log" 2>&1 &
    app_pid=$!
    for step in live-5s live-10s; do
      sleep 5
      kill -0 "$app_pid"
      observe "$ver $step"
    done
    kill -TERM "$app_pid"
    for i in {1..40}; do
      kill -0 "$app_pid" 2>/dev/null || break
      sleep 0.25
    done
    if kill -0 "$app_pid" 2>/dev/null; then exit 1; fi
    wait "$app_pid" || true
    app_pid=''
    observe "$ver after quit"
  fi
done
