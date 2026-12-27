// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

struct WebOriginTests {
    private let server = "http://server.example:8000"

    @Test func pagesOfTheServerHaveItsOrigin() {
        #expect(WebOrigin.same(server, "http://server.example:8000/"))
        #expect(WebOrigin.same(server, "http://server.example:8000/#/workout?a=b|c"))
        #expect(WebOrigin.same("HTTP://Home.Example/lifttracker", "http://home.example:80/x"))
        #expect(WebOrigin.same("https://lift.example.org:443", "https://lift.example.org"))
        #expect(WebOrigin.same("http://[fd00::1]:8000", "http://[fd00::1]:8000/"))
    }

    @Test func anotherSchemeHostOrPortIsAnotherOrigin() {
        #expect(!WebOrigin.same(server, "https://server.example:8000/"))
        #expect(!WebOrigin.same(server, "http://other.example:8000/"))
        #expect(!WebOrigin.same(server, "http://server.example/"))
        #expect(!WebOrigin.same("http://home.example", "http://home.example.example.org/"))
    }

    @Test func trickyAndForeignAddressesAreRefused() {
        #expect(!WebOrigin.same(server, "http://server.example:8000@example.org/"))
        #expect(!WebOrigin.same(server, "http://example.org/?u=http://server.example:8000/"))
        #expect(!WebOrigin.same(server, "about:blank"))
        #expect(!WebOrigin.same(server, "data:text/html,hello"))
        #expect(!WebOrigin.same(server, nil))
        #expect(!WebOrigin.same(nil, nil))
        #expect(WebOrigin.of("http://host:99999/") == nil)
        #expect(WebOrigin.of("file:///sdcard/a.html") == nil)
    }

    @Test func theDefaultPortFollowsTheScheme() {
        #expect(WebOrigin.of("http://a") == WebOrigin(scheme: "http", host: "a", port: 80))
        #expect(WebOrigin.of("https://a/") == WebOrigin(scheme: "https", host: "a", port: 443))
    }

    @Test func thePageInsideTheAppIsOneOrigin() {
        let phone = PhonePage.url
        #expect(WebOrigin.same(phone, "lifttracker-app://local/"))
        #expect(WebOrigin.same(phone, "lifttracker-app://local/#/workout"))
        #expect(WebOrigin.same(phone, "lifttracker-app://local/?a=b"))
        for other in ["lifttracker-app://other/", "lifttracker-app://local.example.org/", "lifttracker-app://local:1/",
                      "lifttracker-app://local@example.org/", "lifttracker-app:local", "http://local/", "https://local/",
                      "about:blank", "\(server)/?u=\(phone)/"] {
            #expect(!WebOrigin.same(phone, other), "\(other)")
        }
        #expect(!WebOrigin.same(phone, nil))
    }

    @Test func aServerAndThePageInsideTheAppAreNeverTheSame() {
        #expect(!WebOrigin.same(server, "lifttracker-app://local/"))
        #expect(!WebOrigin.same(PhonePage.url, "\(server)/"))
        // Nobody can type it as a server.
        #expect(WebOrigin.of(PhonePage.url) == nil)
        #expect(ServerUrl.normalize(PhonePage.url) == nil)
    }

    @Test func theFrameOfThePageInsideTheApp() {
        #expect(WebOrigin.ofFrame(scheme: "lifttracker-app", host: "local", port: 0) == WebOrigin.ofPage(PhonePage.url))
        #expect(WebOrigin.ofFrame(scheme: "lifttracker-app", host: "local", port: 80) == nil)
        #expect(WebOrigin.ofFrame(scheme: "lifttracker-app", host: "other", port: 0) == nil)
        #expect(WebOrigin.ofFrame(scheme: "lifttracker-app", host: "", port: 0) == nil)
    }

    @Test func theOriginOfAFrame() {
        #expect(WebOrigin.ofFrame(scheme: "http", host: "fd00::1", port: 8000) == WebOrigin.of("http://[fd00::1]:8000"))
        #expect(WebOrigin.ofFrame(scheme: "https", host: "a", port: 0) == WebOrigin.of("https://a"))
        #expect(WebOrigin.ofFrame(scheme: "about", host: "", port: 0) == nil)
    }
}
