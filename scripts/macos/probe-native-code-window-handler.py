"""Check the proposed document declaration in disposable macOS PR CI."""
import base64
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
    fixture = Path("electron/src/sportscodeWindow/expanded-recording.synthetic.b64")
    document = base64.b64decode(fixture.read_bytes().strip(), validate=True)
    assert document.startswith(b"bplist00")
    source.write_bytes(document)
    bundle = root / "Working document probe.app"
    contents = bundle / "Contents"
    binary = contents / "MacOS" / "Probe"
    binary.parent.mkdir(parents=True)
    delegate = root / "main.swift"
    delegate.write_text(r"""
import AppKit
import Foundation
final class Receiver: NSObject, NSApplicationDelegate {
    func application(_ sender: NSApplication, openFiles filenames: [String]) {
        let root = Bundle.main.bundleURL.deletingLastPathComponent().standardizedFileURL
        let target = root.appendingPathComponent("delivered.tsv")
        var text = (try? String(contentsOf: target, encoding: .utf8)) ?? ""
        for path in filenames {
            let file = URL(fileURLWithPath: path).standardizedFileURL
            guard file.deletingLastPathComponent().path == root.path,
                  ["Sample.CWcode2SC","Second.CWcode2SC"].contains(file.lastPathComponent) else {
                sender.reply(toOpenOrPrint: .failure); return
            }
            text += "\(ProcessInfo.processInfo.processIdentifier)\t\(file.lastPathComponent)\n"
        }
        do { try text.write(to:target,atomically:true,encoding:.utf8); sender.reply(toOpenOrPrint:.success) }
        catch { sender.reply(toOpenOrPrint:.failure) }
    }
}
let delegate = Receiver()
let app = NSApplication.shared
app.delegate = delegate
app.run()
""")
    subprocess.run(["xcrun", "swiftc", delegate, "-o", binary], check=True)
    with (contents / "Info.plist").open("wb") as file:
        plistlib.dump({
            "CFBundlePackageType": "APPL", "CFBundleExecutable": "Probe",
            "CFBundleIdentifier": "com.kouisk.testing.native-document-handler",
            "CFBundleName": "Working document probe", "CFBundleVersion": "1",
            "CFBundleDocumentTypes": native,
        }, file)
    baseline = subprocess.run(["swift", "scripts/macos/check-native-code-window-handler.swift", "probe", source, bundle])
    if os.environ.get("PROBE_INDIVIDUAL_FILE") == "1":
        (root / "Second.CWcode2SC").write_bytes(document)
        subprocess.run(["swift", "scripts/macos/probe-finder-individual-document.swift", source, bundle], check=True)
        # This experiment measures one individually selected file and never
        # qualifies release. The separate full gate still requires listing.
        raise SystemExit(0)
    subprocess.run(["swift", "scripts/macos/probe-finder-open-with.swift", source, bundle], check=True)
    first = (root / "delivered.tsv").read_text().splitlines()
    assert len(first) == 1 and first[0].split("\t")[1] == source.name
    second = root / "Second.CWcode2SC"
    second.write_bytes(document)
    subprocess.run(["swift", "scripts/macos/probe-finder-open-with.swift", second, bundle], check=True)
    rows = [row.split("\t") for row in (root / "delivered.tsv").read_text().splitlines()]
    assert len(rows) == 2 and rows[0][0] == rows[1][0] and rows[1][1] == second.name
    assert source.read_bytes() == document and second.read_bytes() == document
    print("PASS cold and warm Finder Other, same receiver process, unchanged originals", flush=True)
    baseline.check_returncode()
