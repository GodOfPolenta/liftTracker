// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// Parsing and checks for the server address the user types in (docs/api.md, transport).
public enum ServerUrl {
    /// Trims, drops trailing slashes and checks scheme and host; nil when it is not a usable http(s) URL.
    public static func normalize(_ raw: String) -> String? {
        var text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        while text.hasSuffix("/") { text.removeLast() }
        guard !text.contains(where: { $0.isWhitespace || $0 == "?" || $0 == "#" }),
              let host = hostOf(text),
              host.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber || "-.:".contains($0)) })
        else { return nil }
        return text
    }

    public static func hostOf(_ url: String) -> String? {
        WebOrigin.of(url)?.host.trimmingCharacters(in: CharacterSet(charactersIn: "[]"))
    }

    public static func isHttp(_ url: String) -> Bool {
        url.trimmingCharacters(in: .whitespacesAndNewlines).lowercased().hasPrefix("http://")
    }

    /// True for hosts that stay on the local network: 10/8, 172.16/12, 192.168/16, 100.64/10 (CGNAT, VPN),
    /// loopback, link-local, `localhost`, `*.local`, and IPv6 loopback / unique-local / link-local.
    public static func isPrivateHost(_ host: String) -> Bool {
        let name = host.lowercased().trimmingCharacters(in: CharacterSet(charactersIn: "[]"))
        if let octets = parseIpv4(name) { return isPrivateIpv4(octets) }
        if name == "localhost" || name.hasSuffix(".local") { return true }
        guard name.contains(":") else { return false }
        return name == "::1" || ["fc", "fd", "fe80"].contains { name.hasPrefix($0) }
    }

    /// True when the traffic would cross the internet in clear text (http:// to a non-private host).
    public static func needsCleartextWarning(_ url: String) -> Bool {
        guard isHttp(url), let host = hostOf(url) else { return false }
        return !isPrivateHost(host)
    }

    private static func parseIpv4(_ host: String) -> [Int]? {
        let parts = host.split(separator: ".", omittingEmptySubsequences: false)
        guard parts.count == 4 else { return nil }
        let numbers = parts.compactMap { part -> Int? in
            guard part.allSatisfy({ $0.isASCII && $0.isNumber }), let n = Int(part), n <= 255 else { return nil }
            return n
        }
        return numbers.count == 4 ? numbers : nil
    }

    private static func isPrivateIpv4(_ o: [Int]) -> Bool {
        switch o[0] {
        case 10, 127: true
        case 172: (16...31).contains(o[1])
        case 192: o[1] == 168
        case 100: (64...127).contains(o[1])
        case 169: o[1] == 254
        default: false
        }
    }
}
