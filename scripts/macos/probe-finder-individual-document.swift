import AppKit
import ApplicationServices
import CoreServices
import Foundation
import CryptoKit
import Vision

// Only configure the one synthetic file on an ephemeral hosted runner.
// Finder's All Applications chooser and its recommended list are separate tests.
let env = ProcessInfo.processInfo.environment
guard env["RUNNER_ENVIRONMENT"] == "github-hosted", let temp = env["RUNNER_TEMP"],
      CommandLine.arguments.count == 3, AXIsProcessTrusted(), CGPreflightPostEventAccess() else { exit(2) }
let url = URL(fileURLWithPath: CommandLine.arguments[1]).resolvingSymlinksInPath()
let bundle = URL(fileURLWithPath: CommandLine.arguments[2]).resolvingSymlinksInPath()
let root = url.deletingLastPathComponent()
let product = env["FINDER_PACKAGED_PRODUCT"] == "1"
let dragToApp = product && env["FINDER_DROP_TO_APP"] == "1"
let expectedBundleID = product ? "com.kouisk.sportaglytics" : "com.kouisk.testing.native-document-handler"
guard root.path.hasPrefix(URL(fileURLWithPath:temp).resolvingSymlinksInPath().path + "/"),
      bundle.deletingLastPathComponent() == root, url.lastPathComponent == "Sample.CWcode2SC",
      bundle.lastPathComponent == (product ? "SporTagLytics.app" : "Working document probe.app"),
      Bundle(url:bundle)?.bundleIdentifier == expectedBundleID else { exit(2) }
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
if product {
    guard LSRegisterURL(bundle as CFURL,true) == noErr,
          handler(url) == initial,handler(other) == initial else { stop("product discovery changed the original default") }
    let declared = (Bundle(url:bundle)?.object(forInfoDictionaryKey:"CFBundleDocumentTypes") as? [[String:Any]] ?? []).contains { kind in
        (kind["CFBundleTypeExtensions"] as? [String] ?? []).contains { $0.lowercased()=="cwcode2sc" }
    }
    guard declared == (env["FINDER_CONTROL_ORIGINAL_DECLARATIONS"] != "1") else { stop("installed declaration did not match test arm") }
    print("PASS packaged application discovery retained original defaults, native declaration",declared)
}
if !dragToApp {
var assignment: Bool?
ws.setDefaultApplication(at:bundle,toOpenFileAt:url) { error in
    if let error { print("Per-file selection error:", (error as NSError).domain, (error as NSError).code) }
    assignment = error == nil
}
let callback = until(12,{assignment})
guard callback == true, handler(url) == bundle.path, handler(other) == initial else {
    print("Assignment evidence: callback",callback.map(String.init) ?? "pending","A resolves to product",handler(url)==bundle.path,
          "sibling retained",handler(other)==initial,"frontmost bundle",ws.frontmostApplication?.bundleIdentifier ?? "none")
    stop("explicit one-document assignment")
}
print("PASS Apple file-specific association; sibling association retained")
}

func get(_ node: AXUIElement, _ attribute: String) -> CFTypeRef? {
    var value: CFTypeRef?
    return AXUIElementCopyAttributeValue(node,attribute as CFString,&value) == .success ? value : nil
}
func matches(_ node: AXUIElement, _ wanted:URL) -> Bool {
    if let file = get(node,kAXURLAttribute) as? URL, file.isFileURL && file.resolvingSymlinksInPath().path == wanted.path { return true }
    return [kAXTitleAttribute,kAXDescriptionAttribute,kAXValueAttribute,"AXFilename"].contains { attr in
        guard let text = get(node,attr as String) as? String else { return false }
        return text == wanted.lastPathComponent || text == wanted.deletingPathExtension().lastPathComponent
    }
}
func find(_ node: AXUIElement, _ levels: Int, _ wanted:URL = url) -> AXUIElement? {
    if matches(node,wanted) { return node }
    guard levels > 0 else { return nil }
    for child in get(node,kAXChildrenAttribute) as? [AXUIElement] ?? [] {
        if let result = find(child,levels-1,wanted) { return result }
    }
    return nil
}
func rows() -> [String] {
    ((try? String(contentsOf:receipt,encoding:.utf8)) ?? "").split(separator:"\n").map(String.init)
}
func hash(_ data: Data) -> String { SHA256.hash(data:data).map { String(format:"%02x",$0) }.joined() }
let relative = "native-code-windows/" + hash(Data(url.path.utf8)) + "/" + hash(bytes) + "/CodeWindow.stcw"
let support = try FileManager.default.url(for:.applicationSupportDirectory,in:.userDomainMask,appropriateFor:nil,create:false)
func savedWorkingDocument() -> Bool {
    for appName in ["sportaglytics","SporTagLytics"] {
        let saved = support.appendingPathComponent(appName).appendingPathComponent(relative)
        if let data = try? Data(contentsOf:saved),
           let doc = (try? JSONSerialization.jsonObject(with:data)) as? [String:Any],
           let layout = doc["layout"] as? [String:Any],
           let buttons = layout["buttons"] as? [[String:Any]],
           buttons.contains(where:{ $0["name"] as? String == "Feed" }) &&
           buttons.contains(where:{ $0["name"] as? String == "Throw" }) { return true }
    }
    return false
}
struct CodingViewEvidence {
    var route = false
    var banner = false
    var sourceButton = false
    var inspector = false
    var edit = false
    var roles: Set<String> = []
    var matches:Bool { (route || banner) && (sourceButton || inspector || edit) }
}
func viewEvidence(_ window:AXUIElement) -> CodingViewEvidence {
    var result=CodingViewEvidence()
    var seen=Set<CFHashCode>()
    func visit(_ node:AXUIElement,_ depth:Int) {
        if !seen.insert(CFHash(node)).inserted { return }
        if let role=get(node,kAXRoleAttribute) as? String { result.roles.insert(role) }
        let data=[kAXTitleAttribute,kAXDescriptionAttribute,kAXValueAttribute,kAXHelpAttribute,"AXPlaceholderValue"].compactMap { get(node,$0) as? String }
        let u=get(node,kAXURLAttribute)
        if ((u as? URL)?.absoluteString ?? (u as? String) ?? "").contains("#/coding-panel") { result.route=true }
        result.banner = result.banner || data.contains{ $0.contains("Sportscode のコードウィンドウです") }
        result.sourceButton = result.sourceButton || data.contains{ ["Feed","Throw"].contains($0) }
        result.inspector = result.inspector || data.contains{ $0.contains("取り込んだボタンを選ぶ") }
        result.edit = result.edit || data.contains("編集")
        if depth>0 && !result.matches {
            for child in (get(node,kAXChildrenAttribute) as? [AXUIElement] ?? []) { visit(child,depth-1) }
        }
    }
    visit(window,35)
    return result
}
func codeWindow(_ app: AXUIElement) -> AXUIElement? {
    let windows = get(app,kAXWindowsAttribute) as? [AXUIElement] ?? []
    let found = windows.filter { viewEvidence($0).matches }
    return found.count == 1 ? found[0] : nil
}
// On some hosted images Chromium exposes only the native window frame to
// accessibility clients. Read pixels from this one app window on the runner.
func visibleNativeDocument(_ app: AXUIElement, _ pid:pid_t) -> AXUIElement? {
    guard CGPreflightScreenCaptureAccess(),
          let info=CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements],kCGNullWindowID) as? [[String:Any]] else { return nil }
    let windows = get(app,kAXWindowsAttribute) as? [AXUIElement] ?? []
    for window in windows {
        guard let p=get(window,kAXPositionAttribute),let z=get(window,kAXSizeAttribute),
              CFGetTypeID(p)==AXValueGetTypeID(),CFGetTypeID(z)==AXValueGetTypeID() else { continue }
        var origin=CGPoint.zero, size=CGSize.zero
        guard AXValueGetValue(p as! AXValue,.cgPoint,&origin),AXValueGetValue(z as! AXValue,.cgSize,&size) else { continue }
        let number=info.compactMap { row -> Int? in
            guard (row[kCGWindowOwnerPID as String] as? NSNumber)?.int32Value==pid,
                  (row[kCGWindowLayer as String] as? Int)==0,
                  let bounds=row[kCGWindowBounds as String] as? [String:CGFloat],
                  abs((bounds["X"] ?? -50000)-origin.x)<3,abs((bounds["Y"] ?? -50000)-origin.y)<3,
                  abs((bounds["Width"] ?? -50000)-size.width)<3,abs((bounds["Height"] ?? -50000)-size.height)<3 else { return nil }
            return row[kCGWindowNumber as String] as? Int
        }
        guard number.count==1 else { continue }
        let png=URL(fileURLWithPath:temp).appendingPathComponent("product-window-"+UUID().uuidString+".png")
        defer { try? FileManager.default.removeItem(at:png) }
        func visibleText() -> [VNRecognizedText] {
            let shot=Process()
            shot.executableURL=URL(fileURLWithPath:"/usr/sbin/screencapture")
            shot.arguments=["-x","-o","-l"+String(number[0]),png.path]
            guard (try? shot.run()) != nil else { return [] }
            shot.waitUntilExit()
            guard shot.terminationStatus==0 else { return [] }
            let request=VNRecognizeTextRequest()
            request.recognitionLevel = .accurate
            request.recognitionLanguages=["ja-JP","en-US"]
            guard (try? VNImageRequestHandler(url:png).perform([request])) != nil else { return [] }
            return (request.results ?? []).compactMap{ $0.topCandidates(1).first }
        }
        let text=visibleText(), lines=text.map{$0.string.lowercased()}
        let words=Set(lines.flatMap { $0.split { !$0.isLetter }.map(String.init) })
        let sourceName = !words.isDisjoint(with:["feed","throw"])
        let banner=lines.contains { $0.contains("sportscode") }
        let file=lines.contains { $0.contains("sample") }
        let coding=lines.contains { $0.contains("ラベル") || $0.contains("コードウィンドウ") || $0.contains("コードパネル") }
        print("Local product pixels: fixture button",sourceName,"Sportscode banner",banner,"document name",file,"Code Window controls",coding)
        if sourceName && (banner || coding) { return window }

        // At the default window size several native canvas titles clip or
        // overlap. Open the product's own high-contrast button selector and
        // identify multiple entries belonging to the synthetic document.
        let selector=text.filter {
            let compact=$0.string.filter{!$0.isWhitespace}
            return compact.contains("ボタンを選") || compact.contains("取り込んだボタン")
        }
        guard banner && coding && file,selector.count==1,
              let region=try? selector[0].boundingBox(for:selector[0].string.startIndex..<selector[0].string.endIndex),
              let running=NSRunningApplication(processIdentifier:pid) else { continue }
        _ = running.activate(options:[])
        _ = AXUIElementPerformAction(window,kAXRaiseAction as CFString)
        guard until(3,{running.isActive ? true : nil}) == true else { continue }
        let box=region.boundingBox
        let point=CGPoint(x:origin.x+box.midX*size.width,y:origin.y+(1-box.midY)*size.height)
        var under:AXUIElement?
        var owner:pid_t=0
        guard AXUIElementCopyElementAtPosition(AXUIElementCreateSystemWide(),Float(point.x),Float(point.y),&under) == .success,
              let under, AXUIElementGetPid(under,&owner) == .success, owner==pid else { continue }
        for kind in [CGEventType.leftMouseDown,.leftMouseUp] {
            CGEvent(mouseEventSource:nil,mouseType:kind,mouseCursorPosition:point,mouseButton:.left)?.post(tap:.cghidEventTap)
        }
        let matches=until(5, { () -> Bool? in
            let visible=visibleText().map{ $0.string.lowercased().filter{ $0.isLetter } }
            let names=["samename","awayinput","awaylineout","throw","feed"].filter { name in visible.contains(where:{$0.contains(name)}) }
            return names.count>=2 ? true : nil
        }) == true
        for down in [true,false] {
            CGEvent(keyboardEventSource:nil,virtualKey:53,keyDown:down)?.post(tap:.cghidEventTap)
        }
        print("Visible synthetic selector opened and matched multiple imported buttons:",matches)
        if matches { return window }
    }
    return nil
}
var receiverPID:pid_t?
if product {
    guard NSRunningApplication.runningApplications(withBundleIdentifier:expectedBundleID).isEmpty,
          !savedWorkingDocument() else { stop("cold product precondition") }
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
    if dragToApp {
        guard let fw=get(ax,kAXFocusedWindowAttribute),CFGetTypeID(fw)==AXUIElementGetTypeID(),
              let icon=find(fw as! AXUIElement,12,bundle),
              let p=get(icon,kAXPositionAttribute),let z=get(icon,kAXSizeAttribute),
              CFGetTypeID(p)==AXValueGetTypeID(),CFGetTypeID(z)==AXValueGetTypeID() else { stop("Finder application icon") }
        var top=CGPoint.zero,iconSize=CGSize.zero
        guard AXValueGetValue(p as! AXValue,.cgPoint,&top),AXValueGetValue(z as! AXValue,.cgSize,&iconSize),
              iconSize.width>0,iconSize.height>0 else { stop("Finder application bounds") }
        let dest=CGPoint(x:top.x+iconSize.width/2,y:top.y+iconSize.height/2)
        guard hypot(point.x-dest.x,point.y-dest.y)>12,handler(url)==initial,handler(other)==initial else { stop("unassigned drag precondition") }
        func post(_ kind:CGEventType,_ at:CGPoint) {
            let event=CGEvent(mouseEventSource:nil,mouseType:kind,mouseCursorPosition:at,mouseButton:.left)
            event?.setIntegerValueField(.mouseEventClickState,value:1)
            event?.post(tap:.cghidEventTap)
            RunLoop.current.run(until:Date(timeIntervalSinceNow:0.045))
        }
        post(.mouseMoved,point)
        post(.leftMouseDown,point)
        for step in 1...18 {
            let f=CGFloat(step)/18
            post(.leftMouseDragged,CGPoint(x:point.x+(dest.x-point.x)*f,y:point.y+(dest.y-point.y)*f))
        }
        RunLoop.current.run(until:Date(timeIntervalSinceNow:0.23))
        post(.leftMouseUp,dest)
    } else { for click in 1...2 {
        for kind in [CGEventType.leftMouseDown,.leftMouseUp] {
            let event = CGEvent(mouseEventSource:nil,mouseType:kind,mouseCursorPosition:point,mouseButton:.left)
            event?.setIntegerValueField(.mouseEventClickState,value:Int64(click))
            event?.post(tap:.cghidEventTap)
            RunLoop.current.run(until:Date(timeIntervalSinceNow:0.045))
        }
    }
    }
    if product {
        guard let running = until(15,{
            NSRunningApplication.runningApplications(withBundleIdentifier:expectedBundleID).first {
                $0.bundleURL?.resolvingSymlinksInPath().path == bundle.path
            }
        }) else { stop("real product launch") }
        let target = AXUIElementCreateApplication(running.processIdentifier)
        for key in ["AXManualAccessibility","AXEnhancedUserInterface"] {
            _ = AXUIElementSetAttributeValue(target,key as CFString,kCFBooleanTrue)
        }
        guard until(15,{ savedWorkingDocument() ? true : nil }) == true else { stop("product working file for this exact original") }
        let codingWindow = until(5,{codeWindow(target)}) ?? visibleNativeDocument(target,running.processIdentifier)
        guard let coding = codingWindow, savedWorkingDocument(),
              receiverPID == nil || receiverPID == running.processIdentifier,
              handler(other) == initial, handler(url) == (dragToApp ? initial : bundle.path), try Data(contentsOf:url) == bytes, try Data(contentsOf:other) == bytes
        else {
            let windows = get(target,kAXWindowsAttribute) as? [AXUIElement] ?? []
            print("Product verification: windows", windows.count, "native working file",savedWorkingDocument())
            for window in windows {
                let evidence=viewEvidence(window)
                print("Isolated product window evidence: route",evidence.route,"native banner",evidence.banner,
                      "source button",evidence.sourceButton,"inspector",evidence.inspector,"edit",evidence.edit,
                      "roles",evidence.roles.sorted())
            }
            stop("packaged product Code Window after Finder delivery")
        }
        receiverPID = running.processIdentifier
        print(dragToApp ? "PASS packaged SporTagLytics Finder drop on app icon" : "PASS packaged SporTagLytics Finder double click", expected == 1 ? "cold" : "warm",
              "native Code Window control, working file, original bytes and sibling default")
        if expected == 1 {
            guard let close = get(coding,kAXCloseButtonAttribute), CFGetTypeID(close) == AXUIElementGetTypeID(),
                  AXUIElementPerformAction(close as! AXUIElement,kAXPressAction as CFString) == .success,
                  until(6,{ (get(target,kAXWindowsAttribute) as? [AXUIElement] ?? []).contains(where:{ CFEqual($0,coding) }) ? nil : true }) == true else { stop("close Code Window before warm double click") }
        }
        continue
    }
    guard until(10,{ rows().count == expected ? true : nil }) == true,
          rows().allSatisfy({ $0.hasSuffix("\t"+url.lastPathComponent) }),
          Set(rows().map { $0.components(separatedBy:"\t")[0] }).count == 1,
          handler(other) == initial, try Data(contentsOf:other) == bytes, try Data(contentsOf:url) == bytes
          else { stop("document and receiver after double click \(expected)") }
    print("PASS physical Finder double click", expected == 1 ? "cold" : "warm", "identical source and sibling")
}
