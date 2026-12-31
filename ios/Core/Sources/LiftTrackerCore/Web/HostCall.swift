// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// One call of the page to `window.LiftTrackerHost`, as it arrives in a message (docs/ios.md).
/// The caller first checks that it comes from the main frame of the page shown, the server's or the phone's.
public enum HostCall: Equatable, Sendable {
    /// Not a number when the page gave none.
    case restSince(startEpochMs: Double)
    /// `endEpochMs` is not a number when the page gave none: the rest before it still ends.
    case restStart(endEpochMs: Double, title: String, text: String)
    case restStop
    case watchPublish(json: String)
    /// The routines ready to start on the watch.
    case watchRoutines(json: String)
    case treadmillOpen(workoutId: String, setId: String)
    case machineOpen(workoutId: String, setId: String, kind: MachineKind)
    /// The page took this result: it is not offered again.
    case treadmillTaken(result: String)
    case treadmillDone(workoutId: String, setId: String)
    case treadmillUndone(workoutId: String, setId: String)
    case ownTabs
    case settingsOpen
    /// One subject of the settings; nil, for an id this version does not know, is the whole page.
    case settingsShow(SettingsSubject?)
    /// The page inside the app asks for the server screen.
    case serverOpen
    /// `metric` or `imperial`; any other text means metric.
    case units(system: String)
    /// How many changes only the page has.
    case unsent(count: Int)
    /// `json` is nil when there is nothing the app could write: the page still waits for an answer.
    case saveFile(name: String, json: String?)
    /// For the system's list of apps to send a text to.
    case shareText(String)
    /// An empty text deletes the copy.
    case copyKeep(json: String)
    /// A server's page asks to upload the phone's data; `again` when the person chose it in the settings.
    case phoneAsk(name: String, again: Bool)
    /// The phone's data are all on this server.
    case copyTaken
    /// `json` is nil when it is no backup the app could write: the page still waits for an answer.
    case leaveServer(json: String?, complete: Bool)
    /// The page inside the app stored what `handRead` gave it.
    case handDone

    /// The message handler the calls come to.
    public static let handlerName = "lifttrackerHost"

    /// The largest watch message (docs/watch-protocol.md).
    private static let maxSnapshotBytes = 512 * 1024
    /// Years of workouts are a few MB: more than this is a mistake of the page.
    static let maxFileBytes = 50 * 1024 * 1024

    /// Nil for an unknown method or arguments that cannot be used.
    public static func parse(_ message: String) -> HostCall? {
        guard let data = message.data(using: .utf8),
              let object = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any],
              let method = object["m"] as? String
        else { return nil }
        let arguments = object["a"] as? [Any] ?? []
        func text(_ index: Int) -> String? {
            index < arguments.count ? arguments[index] as? String : nil
        }
        func ids() -> (String, String)? {
            guard let workout = text(0), let set = text(1), isUuid(workout), isUuid(set) else { return nil }
            return (workout, set)
        }
        switch method {
        case "restSince": return .restSince(startEpochMs: arguments.first as? Double ?? .nan)
        case "restStart":
            let end = arguments.first as? Double ?? .nan
            return .restStart(endEpochMs: end, title: text(1) ?? "", text: text(2) ?? "")
        case "restStop": return .restStop
        case "watchPublish":
            guard let json = text(0), !json.isEmpty, json.utf8.count <= maxSnapshotBytes else { return nil }
            return .watchPublish(json: json)
        case "watchRoutines":
            guard let json = text(0), !json.isEmpty, json.utf8.count <= maxSnapshotBytes else { return nil }
            return .watchRoutines(json: json)
        case "treadmillOpen": return ids().map { .treadmillOpen(workoutId: $0.0, setId: $0.1) }
        case "machineOpen":
            guard let (workout, set) = ids(), let kind = text(2).flatMap(MachineKind.init) else { return nil }
            return .machineOpen(workoutId: workout, setId: set, kind: kind)
        case "treadmillTaken": return text(0).map { .treadmillTaken(result: $0) }
        case "treadmillDone": return ids().map { .treadmillDone(workoutId: $0.0, setId: $0.1) }
        case "treadmillUndone": return ids().map { .treadmillUndone(workoutId: $0.0, setId: $0.1) }
        case "ownTabs": return .ownTabs
        case "settingsOpen": return .settingsOpen
        case "settingsShow": return .settingsShow(text(0).flatMap(SettingsSubject.init(rawValue:)))
        case "serverOpen": return .serverOpen
        case "units": return .units(system: text(0) ?? "")
        case "unsent":
            guard let count = (arguments.first as? Double).flatMap({ Int(exactly: $0) }) else { return nil }
            return .unsent(count: max(0, count))
        case "saveFile": return .saveFile(name: text(0) ?? "", json: text(1).flatMap { fits($0) && !$0.isEmpty ? $0 : nil })
        case "shareText": return text(0).flatMap { isShareable($0) ? .shareText($0) : nil }
        case "copyKeep":
            guard let json = text(0), fits(json) else { return nil }
            return .copyKeep(json: json)
        case "phoneAsk": return .phoneAsk(name: text(0) ?? "", again: text(1) == "yes")
        case "copyTaken": return .copyTaken
        case "leaveServer":
            return .leaveServer(json: text(0).flatMap { fits($0) && jsonObject($0) != nil ? $0 : nil }, complete: text(1) == "yes")
        case "handDone": return .handDone
        default: return nil
        }
    }

    private static func fits(_ text: String) -> Bool { text.utf8.count <= maxFileBytes }

    private static func isUuid(_ text: String) -> Bool {
        text.wholeMatch(of: #/[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}/#) != nil
    }
}
