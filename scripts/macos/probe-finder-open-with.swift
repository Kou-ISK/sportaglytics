import AppKit
import ApplicationServices
import Foundation
import Vision

// Operate only on synthetic content in this job's private temporary directory.
let environment = ProcessInfo.processInfo.environment
guard environment["RUNNER_ENVIRONMENT"] == "github-hosted",
      let temp = environment["RUNNER_TEMP"], CommandLine.arguments.count == 3,
      AXIsProcessTrusted(), CGPreflightPostEventAccess() else { exit(2) }
let document = URL(fileURLWithPath: CommandLine.arguments[1]).standardizedFileURL
let bundle = URL(fileURLWithPath: CommandLine.arguments[2]).standardizedFileURL
guard [document, bundle].allSatisfy({ $0.path.hasPrefix(temp + "/") }),
      ["Sample.CWcode2SC","Second.CWcode2SC"].contains(document.lastPathComponent), bundle.lastPathComponent == "Working document probe.app"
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
guard let chooserWindow = chooser else { stop("Other chooser") }
func key(_ code: CGKeyCode, flags: CGEventFlags = []) {
    for down in [true, false] {
        let event = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: down)
        event?.flags = flags
        event?.post(tap: .cghidEventTap)
    }
}
func facts(_ node: AXUIElement, depth: Int) -> [String] {
    var items: [String] = []
    if [kAXButtonRole,kAXPopUpButtonRole,kAXCheckBoxRole].contains(role(node)) {
        items.append("\(role(node))=\(title(node)) enabled=\(get(node,kAXEnabledAttribute) as? Bool ?? false)")
    }
    if depth > 0 {
        for child in children(node) { items += facts(child, depth: depth-1) }
    }
    return items
}
// NSOpenPanel exposes the application filter as an untitled popup on some
// runner images. Verify its actual menu item before selecting an application.
func descendants(_ node: AXUIElement, depth: Int, role wanted: String) -> [AXUIElement] {
    let here = role(node) == wanted ? [node] : []
    return depth == 0 ? here : here + children(node).flatMap { descendants($0, depth: depth-1, role: wanted) }
}
func clickCenter(_ element: AXUIElement) -> Bool {
    guard finder.isActive,
          let p = get(element,kAXPositionAttribute), let z = get(element,kAXSizeAttribute),
          CFGetTypeID(p) == AXValueGetTypeID(), CFGetTypeID(z) == AXValueGetTypeID() else { return false }
    var origin = CGPoint.zero, size = CGSize.zero
    guard AXValueGetValue(p as! AXValue,.cgPoint,&origin), AXValueGetValue(z as! AXValue,.cgSize,&size),
          size.width > 0, size.height > 0 else { return false }
    let point = CGPoint(x: origin.x + size.width/2,y:origin.y + size.height/2)
    for kind in [CGEventType.leftMouseDown,.leftMouseUp] {
        let e = CGEvent(mouseEventSource:nil,mouseType:kind,mouseCursorPosition:point,mouseButton:.left)
        e?.setIntegerValueField(.mouseEventClickState,value:1)
        e?.post(tap:.cghidEventTap)
    }
    return true
}
// Finder's popup can track the pointer during mouse-down. Read only this
// small region of the disposable chooser, and release only on the named item.
func selectTrackedFilter(_ filter: AXUIElement) -> Bool {
    guard finder.isActive, let rawP = get(filter,kAXPositionAttribute), let rawS = get(filter,kAXSizeAttribute),
          CFGetTypeID(rawP) == AXValueGetTypeID(), CFGetTypeID(rawS) == AXValueGetTypeID() else { return false }
    var origin = CGPoint.zero, size = CGSize.zero
    guard AXValueGetValue(rawP as! AXValue,.cgPoint,&origin),
          AXValueGetValue(rawS as! AXValue,.cgSize,&size), size.width > 0, size.height > 0 else { return false }
    let center = CGPoint(x:origin.x+size.width/2,y:origin.y+size.height/2)
    func mouse(_ kind: CGEventType, _ point:CGPoint) {
        let e=CGEvent(mouseEventSource:nil,mouseType:kind,mouseCursorPosition:point,mouseButton:.left)
        e?.setIntegerValueField(.mouseEventClickState,value:1)
        e?.post(tap:.cghidEventTap)
        RunLoop.current.run(until:Date(timeIntervalSinceNow:0.17))
    }
    mouse(.mouseMoved,center)
    mouse(.leftMouseDown,center)
    var finalPoint=center
    defer { mouse(.leftMouseUp,finalPoint) }
    let region=CGRect(x:max(0,origin.x-50),y:max(0,origin.y-100),width:size.width+140,height:size.height+215).integral
    for y in stride(from:region.minY,through:region.maxY,by:5) {
        var item:AXUIElement?
        guard AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(),Float(center.x),Float(y),&item) == .success,
              let item, [kAXTitleAttribute,kAXDescriptionAttribute,kAXValueAttribute].contains(where:{ (get(item,$0) as? String) == "All Applications" }) else { continue }
        finalPoint=CGPoint(x:center.x,y:y)
        mouse(.leftMouseDragged,finalPoint)
        print("Verified All Applications under tracked mouse via accessibility")
        return true
    }
    guard CGPreflightScreenCaptureAccess() else { print("No existing screen capture access for local chooser observation");return false }
    let png=URL(fileURLWithPath:temp).appendingPathComponent("disposable-filter-"+UUID().uuidString+".png")
    defer { try? FileManager.default.removeItem(at:png) }
    let shot=Process()
    shot.executableURL=URL(fileURLWithPath:"/usr/sbin/screencapture")
    shot.arguments=["-x","-R"+[region.minX,region.minY,region.width,region.height].map{String(Int($0))}.joined(separator:","),png.path]
    guard (try? shot.run()) != nil else { return false }
    shot.waitUntilExit()
    guard shot.terminationStatus == 0 else { return false }
    let request=VNRecognizeTextRequest();request.recognitionLevel = .accurate
    let reader=VNImageRequestHandler(url:png)
    guard (try? reader.perform([request])) != nil else { return false }
    let matches=(request.results ?? []).filter { row in
        row.topCandidates(1).first?.string.trimmingCharacters(in:.whitespaces).lowercased() == "all applications"
    }
    guard matches.count == 1,let match=matches.first else { print("All Applications not visually present while tracking verified filter");return false }
    finalPoint=CGPoint(x:region.minX + match.boundingBox.midX * region.width,
                       y:region.minY + (1-match.boundingBox.midY) * region.height)
    mouse(.leftMouseDragged,finalPoint)
    print("Verified All Applications by local recognition of disposable Finder chooser")
    return true
}
let filters = descendants(chooserWindow,depth:8,role:kAXPopUpButtonRole)
    .filter { !title($0).hasPrefix("Where") && get($0,kAXEnabledAttribute) as? Bool == true }
var allApplications = false
for filter in filters {
    guard get(filter,kAXValueAttribute) as? String == "Recommended Applications",
          finder.isActive else { continue }
    if selectTrackedFilter(filter),
       until(2,{ get(filter,kAXValueAttribute) as? String == "All Applications" ? true : nil }) == true {
        allApplications = true
        break
    }
    guard clickCenter(filter) else { continue }
    func attributeString(_ node: AXUIElement, _ key: String) -> String {
        get(node,key) as? String ?? ""
    }
    func namedAll(_ node: AXUIElement) -> Bool {
        ![kAXWindowRole,kAXApplicationRole,kAXPopUpButtonRole].contains(role(node)) &&
          [title(node),attributeString(node,kAXDescriptionAttribute),attributeString(node,kAXValueAttribute)]
            .contains { $0.hasPrefix("All Applications") }
    }
    func focusedElement() -> AXUIElement? {
        guard let raw = get(AXUIElementCreateSystemWide(), kAXFocusedUIElementAttribute),
              CFGetTypeID(raw) == AXUIElementGetTypeID() else { return nil }
        return raw as! AXUIElement
    }
    let all = until(3, {
        let nodes = [filter, chooserWindow, app] + [focusedElement()].compactMap { $0 }
        for node in nodes {
            if let result = find(node,depth:12,match:namedAll) { return result }
        }
        return nil as AXUIElement?
    })
    if let all {
        _ = clickCenter(all) || press(all)
        allApplications = until(3, { get(filter,kAXValueAttribute) as? String == "All Applications" ? true : nil }) == true
    }
    if !allApplications {
        // The Open panel can vend a proxy AX element in Finder while its
        // actual popup lives in the open-panel service. Find the physical
        // control and its owning process before attempting keyboard selection.
        let position = get(filter, kAXPositionAttribute) as! AXValue
        let dimensions = get(filter, kAXSizeAttribute) as! AXValue
        var origin = CGPoint.zero, size = CGSize.zero
        guard AXValueGetValue(position, .cgPoint, &origin),
              AXValueGetValue(dimensions, .cgSize, &size) else { stop("application-filter bounds") }
        let x = Float(origin.x + size.width / 2), y = Float(origin.y + size.height / 2)
        let system = AXUIElementCreateSystemWide()
        func hit(_ atY: Float) -> AXUIElement? {
            var item: AXUIElement?
            return AXUIElementCopyElementAtPosition(system,x,atY,&item) == .success ? item : nil
        }
        func describe(_ node: AXUIElement) -> String {
            var pid: pid_t = 0
            AXUIElementGetPid(node,&pid)
            let owner = NSRunningApplication(processIdentifier:pid)?.bundleIdentifier ?? "unknown"
            return [owner, role(node), title(node), attributeString(node,kAXValueAttribute)].joined(separator:"/")
        }
        print("Filter location:", x, y, "proxy:", describe(filter), "hit:", hit(y).map(describe) ?? "none")
        if let physical = hit(y), role(physical) == kAXPopUpButtonRole {
            _ = AXUIElementSetAttributeValue(physical,kAXFocusedAttribute as CFString,kCFBooleanTrue)
            key(49)
            let item = until(3, {
                // Menu items are often served by the panel process and
                // absent from the original Finder window's AX children.
                for distance in stride(from:-80, through:100, by:5) {
                    if let entry = hit(y + Float(distance)), namedAll(entry) { return entry }
                }
                return nil as AXUIElement?
            })
            if let item {
                print("Hit verified All Applications item:",describe(item))
                _ = press(item) || clickCenter(item)
            } else if let focus = focusedElement(),
                      [kAXMenuRole,kAXMenuItemRole,kAXPopUpButtonRole].contains(role(focus)) {
                key(0) // Type-select All Applications on this hosted US keyboard.
                RunLoop.current.run(until:Date(timeIntervalSinceNow:0.25))
                key(36)
            }
            allApplications = until(3, { get(filter,kAXValueAttribute) as? String == "All Applications" ? true : nil }) == true
        }
        if !allApplications {
            print("Filter after selection:", describe(filter), "focus:", focusedElement().map(describe) ?? "none")
            print("Nearby accessible choices:", Set(stride(from:-60,through:80,by:8).compactMap { hit(y+Float($0)).map(describe) }).sorted())
        }
    }
    if allApplications { break }
    key(53)
}
guard allApplications else { print("Filter controls:",facts(chooserWindow,depth:7)); stop("All Applications filter") }
guard let always = find(chooserWindow,depth:8,match:{ role($0) == kAXCheckBoxRole && title($0) == "Always Open With" }),
      (get(always,kAXValueAttribute) as? NSNumber)?.intValue == 0 else { stop("one-time Open With selection") }
// Go to Folder can be a sibling panel or expose a focused AXComboBox. Ask
// the system for the focused control rather than searching only the old sheet.
func focusedText() -> AXUIElement? {
    let system = AXUIElementCreateSystemWide()
    guard let item = get(system, kAXFocusedUIElementAttribute),
          CFGetTypeID(item) == AXUIElementGetTypeID() else { return nil }
    let control = item as! AXUIElement
    var pid: pid_t = 0
    guard AXUIElementGetPid(control, &pid) == .success,
          let owner = NSRunningApplication(processIdentifier: pid),
          [finder.bundleIdentifier, "com.apple.appkit.xpc.openAndSavePanelService"].contains(owner.bundleIdentifier),
          [kAXTextFieldRole, kAXComboBoxRole, kAXTextAreaRole].contains(role(control)) else { return nil }
    return control
}
key(5, flags: [.maskCommand,.maskShift])
guard until(4, { focusedText() }) != nil else {
    print("Chooser controls:", facts(chooserWindow,depth:6))
    if let focused = get(AXUIElementCreateSystemWide(),kAXFocusedUIElementAttribute),
       CFGetTypeID(focused) == AXUIElementGetTypeID() {
        let element = focused as! AXUIElement
        var pid: pid_t = 0
        AXUIElementGetPid(element,&pid)
        print("Focused role:",role(element),"owner:",NSRunningApplication(processIdentifier:pid)?.bundleIdentifier ?? "unknown")
    }
    stop("Go to Folder focused field")
}
key(0, flags: .maskCommand)
// Paste a whole file path as one Finder edit. Posting a single CG key with
// a long UTF-16 payload may truncate the temporary folder name.
let clipboard = NSPasteboard.general
clipboard.clearContents()
guard clipboard.setString(bundle.path, forType: .string) else { stop("stage disposable application path") }
key(9, flags: .maskCommand)
let expectedPath = bundle.resolvingSymlinksInPath().standardizedFileURL.path
guard until(4, {
    guard let field = focusedText(), let value = get(field,kAXValueAttribute) as? String,
          value.hasPrefix("/") else { return nil as Bool? }
    let path = URL(fileURLWithPath:value).resolvingSymlinksInPath().standardizedFileURL.path
    return path == expectedPath ? true : nil
}) != nil else {
    let value = focusedText().flatMap { get($0,kAXValueAttribute) as? String } ?? ""
    print("Typed path length=\(value.utf16.count), expected=\(bundle.path.utf16.count), ends in probe=\(value.hasSuffix(bundle.lastPathComponent))")
    stop("synthetic application path entry")
}
key(36)
let openButton = until(6, { find(chooserWindow, depth:8) {
    role($0) == kAXButtonRole && ["Open","Choose"].contains(title($0)) && get($0,kAXEnabledAttribute) as? Bool == true
} })
guard let openButton, press(openButton) else { print("Chooser controls:",facts(chooserWindow,depth:6)); stop("chosen app Open button") }
let receipt = document.deletingLastPathComponent().appendingPathComponent("delivered.tsv")
guard let record = until(12,{ (try? String(contentsOf:receipt,encoding:.utf8))?.split(separator:"\n").last.map(String.init).flatMap({ $0.hasSuffix("\t"+document.lastPathComponent) ? $0 : nil }) }),
      record.hasSuffix("\t"+document.lastPathComponent) else { stop("receiving app document identity") }
print("PASS actual Finder Other delivered the selected file")
