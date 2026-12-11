"""Check the proposed document declaration in disposable macOS PR CI."""
import json
import os
import plistlib
import subprocess
import tempfile
from pathlib import Path

if os.environ.get("GITHUB_ACTIONS") != "true" or not os.environ.get("RUNNER_TEMP"):
    raise SystemExit("Requires a disposable Actions runner")

declarations = json.loads(Path("electron-builder.json").read_text())["mac"]["extendInfo"]["CFBundleDocumentTypes"]
native = [d for d in declarations if d.get("CFBundleTypeExtensions") == ["CWcode2SC"]]
assert len(native) == 1
with tempfile.TemporaryDirectory(dir=os.environ["RUNNER_TEMP"]) as temp:
    root = Path(temp)
    source = root / "Sample.CWcode2SC"
    source.write_bytes(b"synthetic")
    bundle = root / "Working document probe.app"
    contents = bundle / "Contents"
    binary = contents / "MacOS" / "Probe"
    binary.parent.mkdir(parents=True)
    subprocess.run(["xcrun", "clang", "-x", "c", "-", "-o", binary],
                   input=b"int main(void) { return 0; }\n", check=True)
    with (contents / "Info.plist").open("wb") as file:
        plistlib.dump({
            "CFBundlePackageType": "APPL", "CFBundleExecutable": "Probe",
            "CFBundleIdentifier": "com.kouisk.testing.native-document-handler",
            "CFBundleName": "Working document probe", "CFBundleVersion": "1",
            "CFBundleDocumentTypes": native,
        }, file)
    subprocess.run(["swift", "scripts/macos/check-native-code-window-handler.swift", "probe", source, bundle], check=True)
