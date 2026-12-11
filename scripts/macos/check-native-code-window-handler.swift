import AppKit
import ApplicationServices
import CoreServices
import Foundation
import UniformTypeIdentifiers

// Read Launch Services' public list. This is not an assertion about Finder's
// graphical menu or a double click. Never set a user's default from this probe.
guard CommandLine.arguments.count == 4 else { exit(2) }
let source = URL(fileURLWithPath: CommandLine.arguments[2])
let bundle = URL(fileURLWithPath: CommandLine.arguments[3])
let workspace = NSWorkspace.shared
func identity(_ url: URL) -> String { url.resolvingSymlinksInPath().standardizedFileURL.path }
func current() -> String? { workspace.urlForApplication(toOpen: source).map(identity) }
let original = current()
if CommandLine.arguments[1] == "probe" {
    guard ProcessInfo.processInfo.environment["GITHUB_ACTIONS"] == "true",
          LSRegisterURL(bundle as CFURL, true) == noErr else { exit(3) }
} else if CommandLine.arguments[1] != "installed" { exit(2) }
let app = identity(bundle)
var listed = false
for _ in 0..<20 {
    listed = workspace.urlsForApplications(toOpen: source).map(identity).contains(app)
    if listed { break }
    RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.1))
}
let retained = current() == original && current() != app
let type = try source.resourceValues(forKeys: [.contentTypeKey]).contentType
guard let type, type.tags[.filenameExtension]?.contains(where: { $0.lowercased() == "cwcode2sc" }) == true else {
    print("FAIL native Code Window type"); exit(4)
}
if CommandLine.arguments[1] == "probe" {
    // Only preflight the disposable runner. Never ask for an accessibility
    // grant, send events, or read the user's screen from this check.
    let finder = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.finder")
    print("Disposable Mac: Finder running=\(!finder.isEmpty), AX trusted=\(AXIsProcessTrusted()), can post events=\(CGPreflightPostEventAccess())")
    print("Synthetic native archive type=\(type.identifier), matches extension lookup=\(type == UTType(filenameExtension: source.pathExtension))")
}
print("Native Code Window handler: initially assigned=\(original != nil), probe became default=\(current() == app)")
print("Native Code Window handler: listed=\(listed), existing default retained=\(retained)")
guard listed && retained else { exit(1) }
