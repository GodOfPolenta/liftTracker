// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

struct ServerUrlTests {
    @Test func normalizesAndRejects() {
        #expect(ServerUrl.normalize("  http://192.168.1.5:8000/ ") == "http://192.168.1.5:8000")
        #expect(ServerUrl.normalize("https://example.org") == "https://example.org")
        #expect(ServerUrl.normalize("") == nil)
        #expect(ServerUrl.normalize("192.168.1.5:8000") == nil)
        #expect(ServerUrl.normalize("ftp://host") == nil)
        #expect(ServerUrl.normalize("http://") == nil)
        #expect(ServerUrl.normalize("http://host?x=1") == nil)
    }

    @Test(arguments: [
        "10.0.0.1", "10.255.255.255", "172.16.0.1", "172.31.255.255", "192.168.0.10", "100.64.0.1",
        "100.127.255.255", "localhost", "nas.local", "127.0.0.1", "::1", "fd12::1",
    ])
    func privateRanges(host: String) {
        #expect(ServerUrl.isPrivateHost(host))
    }

    @Test(arguments: [
        "172.15.0.1", "172.32.0.1", "192.169.0.1", "100.63.0.1", "100.128.0.1", "8.8.8.8", "example.org", "1.2.3",
    ])
    func publicHosts(host: String) {
        #expect(!ServerUrl.isPrivateHost(host))
    }

    @Test func warnsOnlyForHttpToAPublicHost() {
        #expect(ServerUrl.needsCleartextWarning("http://example.org:8000"))
        #expect(ServerUrl.needsCleartextWarning("HTTP://8.8.8.8"))
        #expect(!ServerUrl.needsCleartextWarning("https://example.org"))
        #expect(!ServerUrl.needsCleartextWarning("http://192.168.1.2:8000"))
        #expect(!ServerUrl.needsCleartextWarning("http://truenas.local"))
        #expect(!ServerUrl.needsCleartextWarning("http://[::1]:8000"))
    }
}
