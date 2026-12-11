import AppKit
import Carbon
import CoreGraphics

let env = ProcessInfo.processInfo.environment
guard env["RUNNER_ENVIRONMENT"] == "github-hosted", CGPreflightPostEventAccess(),
      CommandLine.arguments.count == 3,
      let pid = Int32(CommandLine.arguments[1]),
      let front = NSWorkspace.shared.frontmostApplication,
      front.processIdentifier == pid, front.bundleURL?.lastPathComponent == "Electron.app" else {
    print("STOP synthetic key: frontmost test app or existing event access unavailable")
    exit(2)
}
let shape: (Int, [(Int, CGEventFlags)])
switch CommandLine.arguments[2] {
case "Space": shape = (kVK_Space, [])
case "Control+Shift+F8": shape = (kVK_F8, [(kVK_Control, .maskControl), (kVK_Shift, .maskShift)])
case "Shift+>": shape = (kVK_ANSI_Period, [(kVK_Shift, .maskShift)])
default: exit(2)
}
let source = CGEventSource(stateID: .hidSystemState)
func post(_ key: Int, _ down: Bool, _ flags: CGEventFlags) {
    guard NSWorkspace.shared.frontmostApplication?.processIdentifier == pid,
          let event = CGEvent(keyboardEventSource: source, virtualKey: CGKeyCode(key), keyDown: down)
    else { exit(3) }
    event.flags = flags
    event.post(tap: .cghidEventTap)
    Thread.sleep(forTimeInterval: 0.035)
}
var flags = CGEventFlags()
for (key, modifier) in shape.1 {
    flags.insert(modifier)
    post(key, true, flags)
}
post(shape.0, true, flags)
post(shape.0, false, flags)
for (key, modifier) in shape.1.reversed() {
    flags.remove(modifier)
    post(key, false, flags)
}
