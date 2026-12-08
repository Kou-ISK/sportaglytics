import AppKit
import Foundation

// Read-only query: no setDefaultApplication calls. The caller registers test
// bundles in a disposable macOS CI login before invoking this check.
let args = CommandLine.arguments
guard args.count == 3 || args.count == 4 else {
    fatalError("usage: verify-sportscode-open-with.swift FILE BASELINE_APP [CANDIDATE_APP]")
}
let document = URL(fileURLWithPath: args[1])
func canonical(_ url: URL) -> String {
    url.resolvingSymlinksInPath().standardizedFileURL.path
}
let expectedDefault = canonical(URL(fileURLWithPath: args[2]))
let expectedCandidate = args.count == 4
    ? canonical(URL(fileURLWithPath: args[3])) : nil
let workspace = NSWorkspace.shared

// Registration can take a moment to become visible to clients.
let deadline = Date().addingTimeInterval(8)
repeat {
    let defaultApp = workspace.urlForApplication(toOpen: document).map(canonical)
    let candidates = workspace.urlsForApplications(toOpen: document).map(canonical)
    let hasCandidate = expectedCandidate.map { candidates.contains($0) } ?? true
    if defaultApp == expectedDefault && hasCandidate {
        print("Open With: expected primary app retained; requested alternate is visible")
        exit(0)
    }
    RunLoop.current.run(until: Date().addingTimeInterval(0.2))
} while Date() < deadline

func shortPath(_ url: URL) -> String {
    canonical(url).split(separator: "/").suffix(2).joined(separator: "/")
}
let actual = workspace.urlForApplication(toOpen: document).map(shortPath) ?? "none"
let list = workspace.urlsForApplications(toOpen: document).map(shortPath)
FileHandle.standardError.write(Data(
    "Open With \(document.pathExtension): default=\(actual), candidates=\(list)\n".utf8
))
exit(1)
