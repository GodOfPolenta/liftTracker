// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

// Moving between the phone and a server (docs/app-host.md): what the app reads, asks and tells the page.

/// What the app asks before the phone's data go to a server or a server is left.
public enum PhoneQuestion: Equatable, Sendable {
    /// `name` is the person of the server's page.
    case upload(host: String, workouts: Int, routines: Int, name: String)
    /// `complete`: the backup was made right after a sync that worked.
    case leave(host: String, complete: Bool, unsent: Int)
}

/// How much the copy of the phone's page holds (the backup file of docs/local-mode.md).
public struct CopyCounts: Equatable, Sendable {
    public let workouts: Int
    public let routines: Int
    /// Gyms, own exercises and body weights.
    public let others: Int

    public var hasData: Bool { workouts + routines + others > 0 }

    /// Nil when there is no copy or it cannot be read.
    public init?(of copy: String) {
        guard let root = jsonObject(copy) else { return nil }
        func count(_ key: String) -> Int { (root[key] as? [Any])?.count ?? 0 }
        workouts = count("workouts")
        routines = count("routines")
        others = count("gyms") + count("exercises") + count("measurements")
    }
}

func jsonObject(_ text: String) -> [String: Any]? {
    (try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? [String: Any]
}

/// What `handRead` answers. `backup` is a JSON object already and goes in as it is.
public func handText(backup: String, replace: Bool) -> String {
    "{\"replace\":\(replace),\"backup\":\(backup)}"
}

/// A name that comes from a web page, made fit for a dialog.
public func shownName(_ name: String) -> String {
    let maxName = 60
    var plain = String.UnicodeScalarView()
    for scalar in name.unicodeScalars {
        let category = scalar.properties.generalCategory
        if category != .control && category != .format { plain.append(scalar) }
    }
    return String(String(plain).trimmingCharacters(in: .whitespacesAndNewlines).prefix(maxName))
}

/// The host of the server's address; the whole address when it cannot be told.
public func serverHost(_ url: String) -> String {
    WebOrigin.of(url)?.host ?? url
}

/// Answers `phoneAsk`. With a yes the page can read `copy` from then on.
public func phoneAnsweredScript(copy: String?) -> String {
    guard let copy else { return "window.LiftTrackerPhone && window.LiftTrackerPhone.answered('no'); true" }
    return """
    (function () {
      if (window.LiftTrackerHostCopy) window.LiftTrackerHostCopy(\(literal(copy)));
      if (window.LiftTrackerPhone) window.LiftTrackerPhone.answered("yes");
      return true;
    })()
    """
}

/// Why the page of the server is still there after `leaveServer`.
public enum LeaveResult: String, Sendable {
    /// The person stays.
    case closed
    /// The data could not be written, so the server was not left.
    case failed

    public var script: String { "window.LiftTrackerPhone && window.LiftTrackerPhone.left('\(rawValue)'); true" }
}

/// Tells the phone's page that a server's takes its place.
public let phoneLeavingScript =
    "window.LiftTrackerPhone && window.LiftTrackerPhone.leaving && window.LiftTrackerPhone.leaving(); true"
