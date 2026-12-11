import AppKit
import ApplicationServices
import Foundation

// Operate only on synthetic content in this job's private temporary directory.
let environment = ProcessInfo.processInfo.environment
guard environment["RUNNER_ENVIRONMENT"] == "github-hosted",
      let temp = environment["RUNNER_TEMP"], CommandLine.arguments.count == 3,
      AXIsProcessTrusted(), CGPreflightPostEventAccess() else { exit(2) }
let document = URL(fileURLWithPath: CommandLine.arguments[1]).standardizedFileURL
let bundle = URL(fileURLWithPath: CommandLine.arguments[2]).standardizedFileURL
guard [document, bundle].allSatisfy({ $0.path.hasPrefix(temp + "/") }),
      document.lastPathComponent == "Sample.CWcode2SC", bundle.lastPathComponent == "Working document probe.app"
else { exit(2) }
func stop(_ message: String) -> Never { print("FAIL Finder " + message); exit(1) }
func get(_ node: AXUIElement, _ key: String) -> CFTypeRef? {
    var value: CFTypeRef?
    return AXUIElementCopyAttributeValue(node, key as CFString, &value) == .success ? value : nil
}
func children(_ node: AXUIElement) -> [AXUIElement] { get(node, kAXChildrenAttribute) as? [AXUIElement] ?? [] }
func title(_ node: AXUIElement) -> String { get(node, kAXTitleAttribute) as? String ?? "" }
func role(_ node: AXUIElement) -> String { get(node, kAXRoleAttribute) as? String ?? "" }
func find(_ node: AXUIElement, depth: Int, match: (AXUIElement) -> Bool) -> AXUIElement? {
    if match(node) { return node }
    if depth > 0 {
        for child in children(node) {
            if let result = find(child, depth: depth - 1, match: match) { return result }
        }
    }
    return nil
}
func until<T>(_ seconds: Double, _ work: () -> T?) -> T? {
    let end = Date().addingTimeInterval(seconds)
    repeat {
        if let value = work() { return value }
        RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.1))
    } while Date() < end
    return nil
}
func press(_ node: AXUIElement) -> Bool { AXUIElementPerformAction(node, kAXPressAction as CFString) == .success }
NSWorkspace.shared.activateFileViewerSelecting([document])
guard let finder = NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.finder").first else { stop("process") }
finder.activate(options: [])
let app = AXUIElementCreateApplication(finder.processIdentifier)
guard until(6, { (get(app, kAXFocusedWindowAttribute) != nil && finder.isActive) ? true : nil }) != nil else { stop("file selection") }
guard let menuObject = get(app, kAXMenuBarAttribute), CFGetTypeID(menuObject) == AXUIElementGetTypeID() else { stop("menu bar") }
let menu = menuObject as! AXUIElement
guard let file = children(menu).first(where: { title($0) == "File" }), press(file) else { stop("File menu") }
guard let openWith = until(6, { find(file, depth: 4) { title($0) == "Open With" } }) else { stop("Open With menu item") }
guard let other = until(6, { find(openWith, depth: 4) {
    ["Other…", "Other...", "Other"].contains(title($0))
} }) ?? { _ = press(openWith); return until(6, { find(openWith, depth: 4) { title($0).hasPrefix("Other") } }) }() else { stop("Other menu item") }
let listed = find(openWith, depth: 4) { title($0).contains("Working document probe") } != nil
guard press(other) else { stop("open Other chooser") }
let chooser = until(12, { find(app, depth: 7) { role($0) == kAXSheetRole || role($0) == kAXDialogSubrole ||
    (role($0) == kAXWindowRole && (title($0).contains("Choose") || title($0).contains("Open With"))) } })
guard chooser != nil else { stop("Other chooser presentation") }
print("PASS actual Finder File > Open With > Other; ordinary menu listed probe=\(listed)")
