import AppKit
import ApplicationServices
import Foundation

// Only configure the one synthetic file on an ephemeral hosted runner.
// Finder's All Applications chooser and its recommended list are separate tests.
let env = ProcessInfo.processInfo.environment
guard env["RUNNER_ENVIRONMENT"] == "github-hosted", let temp = env["RUNNER_TEMP"],
      CommandLine.arguments.count == 3, AXIsProcessTrusted(), CGPreflightPostEventAccess() else { exit(2) }
let url = URL(fileURLWithPath: CommandLine.arguments[1]).resolvingSymlinksInPath()
let bundle = URL(fileURLWithPath: CommandLine.arguments[2]).resolvingSymlinksInPath()
let root = url.deletingLastPathComponent()
guard root.path.hasPrefix(URL(fileURLWithPath:temp).resolvingSymlinksInPath().path + "/"),
      bundle.deletingLastPathComponent() == root, url.lastPathComponent == "Sample.CWcode2SC",
      bundle.lastPathComponent == "Working document probe.app",
      Bundle(url:bundle)?.bundleIdentifier == "com.kouisk.testing.native-document-handler" else { exit(2) }
let other = root.appendingPathComponent("Second.CWcode2SC")
let receipt = root.appendingPathComponent("delivered.tsv")
let ws = NSWorkspace.shared
func stop(_ stage: String) -> Never { print("FAIL per-file " + stage); exit(1) }
func until<T>(_ seconds: Double, _ check: () -> T?) -> T? {
    let deadline = Date().addingTimeInterval(seconds)
    repeat {
        if let answer = check() { return answer }
        RunLoop.current.run(until:Date(timeIntervalSinceNow:0.1))
    } while Date() < deadline
    return nil
}
func handler(_ file: URL) -> String? { ws.urlForApplication(toOpen:file)?.resolvingSymlinksInPath().path }
let bytes = try Data(contentsOf:url)
guard try Data(contentsOf:other) == bytes, handler(url) == handler(other),
      handler(url) != bundle.path, !FileManager.default.fileExists(atPath:receipt.path) else { stop("initial state") }
let initial = handler(other)
var assignment: Bool?
ws.setDefaultApplication(at:bundle,toOpenFileAt:url) { error in
    if let error { print("Per-file selection error:", (error as NSError).domain, (error as NSError).code) }
    assignment = error == nil
}
guard until(12,{assignment}) == true, handler(url) == bundle.path, handler(other) == initial else { stop("explicit one-document assignment") }
print("PASS Apple file-specific association; sibling association retained")
func get(_ node: AXUIElement, _ attribute: String) -> CFTypeRef? {
    var value: CFTypeRef?
    return AXUIElementCopyAttributeValue(node,attribute as CFString,&value) == .success ? value : nil
}
func matches(_ node: AXUIElement) -> Bool {
    if let file = get(node,kAXURLAttribute) as? URL, file.isFileURL && file.resolvingSymlinksInPath().path == url.path { return true }
    return [kAXTitleAttribute,kAXDescriptionAttribute,kAXValueAttribute,"AXFilename"].contains { attr in
        guard let text = get(node,attr as String) as? String else { return false }
        return text == url.lastPathComponent || text == url.deletingPathExtension().lastPathComponent
    }
}
func find(_ node: AXUIElement, _ levels: Int) -> AXUIElement? {
    if matches(node) { return node }
    guard levels > 0 else { return nil }
    for child in get(node,kAXChildrenAttribute) as? [AXUIElement] ?? [] {
        if let result = find(child,levels-1) { return result }
    }
    return nil
}
func rows() -> [String] {
    ((try? String(contentsOf:receipt,encoding:.utf8)) ?? "").split(separator:"\n").map(String.init)
}
for expected in 1...2 {
    ws.activateFileViewerSelecting([url])
    guard let finder = NSRunningApplication.runningApplications(withBundleIdentifier:"com.apple.finder").first else { stop("Finder launch") }
    finder.activate(options:[])
    let ax = AXUIElementCreateApplication(finder.processIdentifier)
    guard let item = until(8,{
        guard finder.isActive, let window = get(ax,kAXFocusedWindowAttribute),
              CFGetTypeID(window) == AXUIElementGetTypeID() else { return nil as AXUIElement? }
        return find(window as! AXUIElement,12)
    }) else { stop("selected Finder document") }
    guard let p = get(item,kAXPositionAttribute), let s = get(item,kAXSizeAttribute),
          CFGetTypeID(p) == AXValueGetTypeID(), CFGetTypeID(s) == AXValueGetTypeID() else { stop("selected item bounds") }
    var origin = CGPoint.zero, dimensions = CGSize.zero
    guard AXValueGetValue(p as! AXValue,.cgPoint,&origin), AXValueGetValue(s as! AXValue,.cgSize,&dimensions),
          dimensions.width > 0, dimensions.height > 0 else { stop("selected item position") }
    let point = CGPoint(x:origin.x + dimensions.width/2,y:origin.y + dimensions.height/2)
    for click in 1...2 {
        for kind in [CGEventType.leftMouseDown,.leftMouseUp] {
            let event = CGEvent(mouseEventSource:nil,mouseType:kind,mouseCursorPosition:point,mouseButton:.left)
            event?.setIntegerValueField(.mouseEventClickState,value:Int64(click))
            event?.post(tap:.cghidEventTap)
            RunLoop.current.run(until:Date(timeIntervalSinceNow:0.045))
        }
    }
    guard until(10,{ rows().count == expected ? true : nil }) == true,
          rows().allSatisfy({ $0.hasSuffix("\t"+url.lastPathComponent) }),
          Set(rows().map { $0.components(separatedBy:"\t")[0] }).count == 1,
          handler(other) == initial, try Data(contentsOf:other) == bytes, try Data(contentsOf:url) == bytes
          else { stop("document and receiver after double click \(expected)") }
    print("PASS physical Finder double click", expected == 1 ? "cold" : "warm", "identical source and sibling")
}
