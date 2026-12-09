import AppKit
import Foundation

// Query Launch Services without registering an application or changing a preference.
guard CommandLine.arguments.count == 3 else { exit(2) }
let urls = CommandLine.arguments.dropFirst().map { URL(fileURLWithPath: $0) }
let observed = urls.map { url -> String in
    guard let app = NSWorkspace.shared.urlForApplication(toOpen: url) else { return "(unassigned)" }
    if app.lastPathComponent == "SporTagLytics.app" { exit(1) }
    return app.resolvingSymlinksInPath().standardizedFileURL.path
}
for path in observed { print(path) }
