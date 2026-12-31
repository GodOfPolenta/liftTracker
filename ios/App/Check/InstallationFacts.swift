// SPDX-License-Identifier: AGPL-3.0-or-later
import LiftTrackerCore
import UserNotifications

/// What "Check the installation" looks at (docs/ios.md).
struct InstallationFacts {
    var phoneProfile: EmbeddedProfile?
    var watchProfile: EmbeddedProfile?
    var watch = WatchStatus()
    /// TestFlight and the App Store take the profile out of the app. On a device no other app runs without one.
    var fromApple: Bool {
        #if targetEnvironment(simulator)
        false
        #else
        phoneProfile == nil
        #endif
    }
    var lastHeart: Date?
    var notificationsAllowed = false
    var serverConfigured = false
    /// The page inside the app is used: no server is needed.
    var phoneOnly = false
    /// Nil while the server is being asked.
    var server: ConnectionStatus?
    var serverCode: Int?

    static func embeddedProfile(_ bundle: URL) -> EmbeddedProfile? {
        let file = bundle.appendingPathComponent("embedded.mobileprovision")
        return (try? Data(contentsOf: file)).flatMap(EmbeddedProfile.parse)
    }

    /// The profile of the watch app inside the app, whatever a signing tool called it.
    static func watchEmbeddedProfile() -> EmbeddedProfile? {
        let folder = Bundle.main.bundleURL.appendingPathComponent("Watch", isDirectory: true)
        let apps = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
        return apps.filter { $0.pathExtension == "app" }.compactMap(embeddedProfile).first
    }
}

/// One line of the check: a sign, what it says and what to do when it fails.
struct CheckLine: Identifiable, Equatable {
    enum Sign: Equatable {
        case ok, warning, problem, unknown
    }

    let id: String
    let sign: Sign
    let title: String
    let detail: String
    var advice: String?

    static func lines(_ facts: InstallationFacts, now: Date = Date()) -> [CheckLine] {
        [
            signature("phone", facts.phoneProfile, fromApple: facts.fromApple, now: now),
            signature("watch", facts.watchProfile, fromApple: facts.fromApple, now: now),
            health("phone", facts.phoneProfile, fromApple: facts.fromApple),
            health("watch", facts.watchProfile, fromApple: facts.fromApple),
            paired(facts.watch),
            installed(facts.watch),
            reachable(facts.watch),
            heart(facts.lastHeart),
            notifications(facts.notificationsAllowed),
            server(facts),
        ]
    }

    private static func line(
        _ id: String, _ sign: Sign, _ titleKey: String, _ detail: String, advice: String? = nil
    ) -> CheckLine {
        CheckLine(id: id, sign: sign, title: L(titleKey), detail: detail, advice: sign == .ok ? nil : advice)
    }

    private static func signature(
        _ device: String, _ profile: EmbeddedProfile?, fromApple: Bool, now: Date
    ) -> CheckLine {
        let id = "signature_\(device)"
        if fromApple { return line(id, .ok, "check_\(id)", L("check_from_apple")) }
        guard let expires = profile?.expires else {
            return line(id, .unknown, "check_\(id)", L("check_no_profile"), advice: L("check_no_profile_advice"))
        }
        let date = expires.formatted(date: .abbreviated, time: .shortened)
        let left = expires.timeIntervalSince(now)
        if left <= 0 {
            return line(id, .problem, "check_\(id)", L("check_expired", date), advice: L("check_renew_advice"))
        }
        // Less than two days: renew before the next workout.
        let sign: Sign = left < 2 * 86_400 ? .warning : .ok
        return line(id, sign, "check_\(id)", L("check_valid_until", date), advice: L("check_renew_advice"))
    }

    private static func health(_ device: String, _ profile: EmbeddedProfile?, fromApple: Bool) -> CheckLine {
        let id = "health_\(device)"
        // scripts/testflight.sh uploads nothing without it.
        if fromApple { return line(id, .ok, "check_\(id)", L("check_included")) }
        guard let profile else { return line(id, .unknown, "check_\(id)", L("check_no_profile")) }
        return line(
            id, profile.hasHealthKit ? .ok : .problem, "check_\(id)",
            L(profile.hasHealthKit ? "check_included" : "check_missing"), advice: L("check_health_advice"))
    }

    private static func paired(_ watch: WatchStatus) -> CheckLine {
        line("paired", watch.paired ? .ok : .problem, "check_paired",
             L(watch.paired ? "check_yes" : "check_no"), advice: L("check_paired_advice"))
    }

    private static func installed(_ watch: WatchStatus) -> CheckLine {
        line("installed", watch.installed ? .ok : .problem, "check_installed",
             L(watch.installed ? "check_yes" : "check_no"), advice: L("check_installed_advice"))
    }

    private static func reachable(_ watch: WatchStatus) -> CheckLine {
        line("reachable", watch.reachable ? .ok : .warning, "check_reachable",
             L(watch.reachable ? "check_yes" : "check_no"), advice: L("check_reachable_advice"))
    }

    private static func heart(_ last: Date?) -> CheckLine {
        line("heart", last == nil ? .warning : .ok, "check_heart",
             last?.formatted(date: .abbreviated, time: .shortened) ?? L("check_never"),
             advice: L("check_heart_advice"))
    }

    private static func notifications(_ allowed: Bool) -> CheckLine {
        line("notifications", allowed ? .ok : .problem, "check_notifications",
             L(allowed ? "check_allowed" : "check_not_allowed"), advice: L("check_notifications_advice"))
    }

    private static func server(_ facts: InstallationFacts) -> CheckLine {
        if !facts.serverConfigured && facts.phoneOnly {
            return line("server", .ok, "check_server", L("check_server_phone"))
        }
        if !facts.serverConfigured {
            return line("server", .problem, "check_server", L("check_server_none"), advice: L("health_no_server"))
        }
        guard let status = facts.server else {
            return line("server", .unknown, "check_server", L("server_testing"))
        }
        return line(
            "server", status == .ok ? .ok : .problem, "check_server",
            ServerScreen.text(status, code: facts.serverCode, advised: true), advice: L("check_server_advice"))
    }
}
