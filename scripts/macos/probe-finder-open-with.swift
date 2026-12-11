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
// A popup may track its menu inside the AXPress call. Keep its event
// observer on the main run loop while the action is sent on another thread.
let allName = "All Applications"
func selectedFilter(_ value: String) -> AXUIElement? {
    find(app, depth: 13) {
        role($0) == kAXPopUpButtonRole && get($0,kAXValueAttribute) as? String == value
    }
}
guard let filter = selectedFilter("Recommended Applications") else { stop("initial filter") }
func actions(_ node: AXUIElement) -> [String] {
    var value: CFArray?
    guard AXUIElementCopyActionNames(node, &value) == .success else { return [] }
    return value as? [String] ?? []
}
func namedChoice(_ node: AXUIElement) -> AXUIElement? {
    find(node, depth: 5) {
        role($0) == kAXMenuItemRole &&
        [title($0), get($0,kAXDescriptionAttribute) as? String, get($0,kAXValueAttribute) as? String].contains(allName)
    }
}
var openedMenus = 0
var choicePressed = false
let callback: AXObserverCallback = { _, element, _, _ in
    openedMenus += 1
    if !choicePressed, let exact = namedChoice(element) {
        choicePressed = press(exact)
    }
}
var observers = [AXObserver]()
let processes = [finder] + NSRunningApplication.runningApplications(
    withBundleIdentifier: "com.apple.appkit.xpc.openAndSavePanelService"
)
for process in processes {
    var observer: AXObserver?
    guard AXObserverCreate(process.processIdentifier, callback, &observer) == .success,
          let observer else { continue }
    let root = AXUIElementCreateApplication(process.processIdentifier)
    let status = AXObserverAddNotification(observer,root,kAXMenuOpenedNotification as CFString,nil)
    print("Menu notification registration", process == finder ? "Finder" : "Panel", status.rawValue)
    guard status == .success else { continue }
    observers.append(observer)
    CFRunLoopAddSource(CFRunLoopGetCurrent(),AXObserverGetRunLoopSource(observer),.defaultMode)
}
let names = actions(filter)
print("Filter supports press",names.contains(kAXPressAction),"show menu",names.contains(kAXShowMenuAction))
guard !observers.isEmpty, names.contains(kAXPressAction) else { stop("popup press unavailable") }
// AXShowMenu returned success without opening a menu on this control. Use
// its primary press, allowing the caller to keep observing the native menu.
var valueWritable = DarwinBoolean(false)
let writable = AXUIElementIsAttributeSettable(filter,kAXValueAttribute as CFString,&valueWritable)
print("Popup value directly adjustable",writable == .success && valueWritable.boolValue)
if writable == .success && valueWritable.boolValue {
    _ = AXUIElementSetAttributeValue(filter,kAXValueAttribute as CFString,allName as CFString)
}
if selectedFilter(allName) == nil {
    DispatchQueue.global().async {
        let result = AXUIElementPerformAction(filter,kAXPressAction as CFString)
        print("Primary popup press returned",result.rawValue)
    }
}
let verified = until(8, {
    if !choicePressed {
        // The popup and panel may be recreated during tracking. Verify the
        // exact visible item through a current accessibility object.
        let system = AXUIElementCreateSystemWide()
        if let raw = get(system,kAXFocusedUIElementAttribute), CFGetTypeID(raw) == AXUIElementGetTypeID() {
            let focused = raw as! AXUIElement
            if let exact = namedChoice(focused) { choicePressed = press(exact) }
        }
    }
    return selectedFilter(allName) != nil ? true : nil
})
print("Menu observation: opened",openedMenus,"exact item pressed",choicePressed,"value confirmed",verified == true)
guard verified == true else { stop("live All Applications filter") }
guard let activePanel = until(3,{ find(app,depth:9) {
    (role($0) == kAXWindowRole || role($0) == kAXSheetRole) &&
    find($0,depth:8,match:{role($0) == kAXCheckBoxRole && title($0) == "Always Open With"}) != nil
} }) else { stop("current chooser after filter") }
guard let always = find(activePanel,depth:8,match:{ role($0) == kAXCheckBoxRole && title($0) == "Always Open With" }),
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
let openButton = until(6, { find(app, depth:12) {
    role($0) == kAXButtonRole && ["Open","Choose"].contains(title($0)) && get($0,kAXEnabledAttribute) as? Bool == true
} })
guard let openButton, press(openButton) else { print("Chooser controls:",facts(chooserWindow,depth:6)); stop("chosen app Open button") }
let receipt = document.deletingLastPathComponent().appendingPathComponent("delivered.tsv")
guard let record = until(12,{ (try? String(contentsOf:receipt,encoding:.utf8))?.split(separator:"\n").last.map(String.init).flatMap({ $0.hasSuffix("\t"+document.lastPathComponent) ? $0 : nil }) }),
      record.hasSuffix("\t"+document.lastPathComponent) else { stop("receiving app document identity") }
print("PASS actual Finder Other delivered the selected file")
