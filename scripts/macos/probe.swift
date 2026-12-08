import AppKit
import Foundation
import UniformTypeIdentifiers
let root = URL(fileURLWithPath: CommandLine.arguments[1])
let stage = CommandLine.arguments[2]
let ws = NSWorkspace.shared
func describe(_ app: URL?) -> String {
    guard let app else { return "none" }
    return app.standardizedFileURL.pathComponents.suffix(2).joined(separator: "/")
}
for name in ["Probe.SCVideo", "Probe.CWcode2SC"] {
    let url = root.appendingPathComponent(name)
    let type = try url.resourceValues(forKeys: [.contentTypeKey]).contentType?.identifier ?? "unknown"
    let preferred = describe(ws.urlForApplication(toOpen: url))
    let apps = ws.urlsForApplications(toOpen: url).map { describe($0) }.joined(separator: ",")
    print("[\(stage)] \(name) type=\(type) preferred=\(preferred) candidates=\(apps)")
    if stage == "baseline", preferred != "probe/Baseline.app" { exit(2) }
}
