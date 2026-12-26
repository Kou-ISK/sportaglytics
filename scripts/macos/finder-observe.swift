import AppKit
import Foundation

// Observe only. No registration, preference setters, accessibility, or events.
guard CommandLine.arguments.count == 4,
      ProcessInfo.processInfo.environment["RUNNER_ENVIRONMENT"] == "github-hosted" else { exit(2) }
let ws = NSWorkspace.shared
let urls = CommandLine.arguments.dropFirst().map { URL(fileURLWithPath: $0) }
let baseline = CommandLine.arguments[3] == "-"
let identifier = "com.kouisk.sportaglytics"
func identity(_ url: URL) -> String { url.resolvingSymlinksInPath().standardizedFileURL.path }
let running = NSRunningApplication.runningApplications(withBundleIdentifier: identifier)
guard running.count <= 1 else { exit(3) }
if !baseline {
    guard let bundle = Bundle(url: urls[2]), bundle.bundleIdentifier == identifier,
          let types = bundle.object(forInfoDictionaryKey: "CFBundleDocumentTypes") as? [[String: Any]] else { exit(4) }
    let matches = types.filter { item in
        (item["CFBundleTypeExtensions"] as? [String] ?? []).contains { $0.lowercased() == "cwcode2sc" }
    }
    guard matches.count == 1, matches[0]["LSHandlerRank"] as? String == "None",
          matches[0]["CFBundleTypeRole"] as? String == "Viewer" else { exit(5) }
    if let app = running.first {
        guard app.bundleURL.map(identity) == identity(urls[2]) else { exit(6) }
    }
}
let support = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: false)
let listed = ws.urlsForApplications(toOpen: urls[0]).contains { app in
    baseline ? Bundle(url: app)?.bundleIdentifier == identifier : identity(app) == identity(urls[2])
}
let result: [String: Any] = [
    "a": ws.urlForApplication(toOpen: urls[0]).map(identity) ?? "",
    "b": ws.urlForApplication(toOpen: urls[1]).map(identity) ?? "",
    "listed": listed, "pid": Int(running.first?.processIdentifier ?? 0), "support": support.path
]
FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: result))
