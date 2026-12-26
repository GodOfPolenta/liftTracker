// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation

/// Scheme, host and port of an http(s) address: what decides which pages belong to the server.
public struct WebOrigin: Equatable, Sendable {
    public let scheme: String
    public let host: String
    public let port: Int

    public init(scheme: String, host: String, port: Int) {
        self.scheme = scheme
        self.host = host
        self.port = port
    }

    private static let httpPort = 80
    private static let httpsPort = 443
    private static let maxPort = 65_535

    /// Nil for anything that is not a plain http(s) address, including one with user information.
    public static func of(_ url: String?) -> WebOrigin? {
        // Only the start of the address is read: paths and queries may hold anything.
        guard let text = url?.trimmingCharacters(in: .whitespacesAndNewlines),
              let start = text.prefixMatch(of: #/([Hh][Tt][Tt][Pp][Ss]?)://([^/?#\\@\s]+)(?=[/?#]|$)/#),
              let parts = start.output.2.wholeMatch(of: #/(\[[0-9a-fA-F:.]+\]|[^:\[\]]+)(?::([0-9]*))?/#)
        else { return nil }
        let scheme = start.output.1.lowercased()
        var port = scheme == "https" ? httpsPort : httpPort
        if let digits = parts.output.2, !digits.isEmpty {
            guard let value = Int(digits), value <= maxPort else { return nil }
            port = value
        }
        return WebOrigin(scheme: scheme, host: parts.output.1.lowercased(), port: port)
    }

    /// The origin WebKit gives for a frame: an IPv6 host may come without brackets, port 0 is the default one.
    public static func ofFrame(scheme: String, host: String, port: Int) -> WebOrigin? {
        let name = host.contains(":") && !host.hasPrefix("[") ? "[\(host)]" : host
        guard !name.isEmpty else { return nil }
        return of("\(scheme)://\(name)" + (port > 0 ? ":\(port)" : ""))
    }

    public static func same(_ serverUrl: String?, _ pageUrl: String?) -> Bool {
        guard let server = of(serverUrl) else { return false }
        return server == of(pageUrl)
    }
}
