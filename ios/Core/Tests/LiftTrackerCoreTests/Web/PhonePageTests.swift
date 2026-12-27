// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

struct PhonePageTests {
    private let origin = "lifttracker-app://local"

    private func path(_ url: String) -> String? {
        guard case let .file(path, _, _) = PageRequest.read(method: "GET", url: url) else { return nil }
        return path
    }

    @Test func theAddressNeverChanges() {
        #expect(PhonePage.url == origin)
    }

    @Test func theRootIsTheIndex() {
        #expect(path("\(origin)/") == "index.html")
        #expect(path(origin) == "index.html")
        #expect(path("\(origin)/?a=/../b#/workout") == "index.html")
        #expect(path("\(origin)?a") == "index.html")
    }

    @Test func queryAndFragmentAreIgnored() {
        #expect(path("\(origin)/assets/index-a1.js?v=2#x") == "assets/index-a1.js")
        #expect(path("\(origin)/a%20b+c.svg") == "a b+c.svg")
    }

    @Test(arguments: [
        ("a.js", "text/javascript"), ("a.css", "text/css"), ("a.html", "text/html"), ("a.json", "application/json"),
        ("a.svg", "image/svg+xml"), ("a.webp", "image/webp"), ("a.woff2", "font/woff2"), ("a.PNG", "image/png"),
        ("a.webmanifest", "application/manifest+json"), ("a.bin", "application/octet-stream"),
        ("LICENSE", "application/octet-stream"),
    ])
    func mimeTypesFollowTheName(_ name: String, _ type: String) {
        #expect(PageRequest.read(method: "GET", url: "\(origin)/\(name)")
            == .file(path: name, mimeType: type, headOnly: false))
    }

    @Test(arguments: [
        "/../secret", "/a/../../b", "/%2e%2e/b", "/a%2F..%2Fb", "/a//b", "//a", "/a/", "/./a", "/a%5Cb", "/a%00b", "/a%0Ab",
        "/%zz",
    ])
    func pathsThatLeaveTheFolderAreMissing(_ path: String) {
        #expect(PageRequest.read(method: "GET", url: origin + path) == .missing)
    }

    @Test(arguments: [
        "https://local/index.html", "lifttracker-app://other/index.html", "lifttracker-app://local.example.org/",
        "lifttracker-app://local:80/", "file:///index.html", "",
    ])
    func otherAddressesAreMissing(_ url: String) {
        #expect(PageRequest.read(method: "GET", url: url) == .missing)
    }

    @Test func onlyGetAndHead() {
        #expect(PageRequest.read(method: "POST", url: "\(origin)/index.html") == .missing)
        #expect(PageRequest.read(method: "HEAD", url: "\(origin)/")
            == .file(path: "index.html", mimeType: "text/html", headOnly: true))
    }
}
