// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

struct PairingTests {
    private func read(_ code: Int?, _ body: String = "") -> ClaimResult {
        PairingClaim.read(httpCode: code, body: Data(body.utf8))
    }

    @Test func codesAreReadAsTheServerReadsThem() {
        #expect(PairingCode.normalize(" abcd-2345 ") == "ABCD2345")
        #expect(PairingCode.normalize("AB CD 23 45") == "ABCD2345")
        #expect(PairingCode.normalize("oIlL0000") == "01110000")
    }

    @Test(arguments: ["", "ABCD234", "ABCD23456", "ABCD234U", "ABCD234è"])
    func otherTextIsNoCode(_ text: String) {
        #expect(PairingCode.normalize(text) == nil)
    }

    @Test func theCodeFieldTakesACodeOrAToken() {
        #expect(Credential.read(" lt_a\nbc ") == .token("lt_abc"))
        #expect(Credential.read("abcd-2345") == .code("ABCD2345"))
        #expect(Credential.read("something") == nil)
    }

    @Test func aLinkGivesServerAndCode() {
        let home = PairingLink("lifttracker://pair?server=http%3A%2F%2F192.168.1.10%3A8000%2F&code=abcd-2345")
        #expect(home?.server == "http://192.168.1.10:8000")
        #expect(home?.code == "ABCD2345")
        let other = PairingLink("lifttracker://pair/?code=ABCD2345&server=https%3A%2F%2Fhome.example%2Flift+tracker")
        #expect(other?.server == "https://home.example/lift+tracker")
        #expect(!"\(String(describing: home)) \(String(reflecting: home))".contains("ABCD"))
    }

    @Test(arguments: [
        "", "lifttracker://pair", "lifttracker://pair?server=http%3A%2F%2Fhome.local", "lifttracker://pair?code=ABCD2345",
        "lifttracker://pair?server=http%3A%2F%2Fhome.local&code=ABC",
        "lifttracker://other?server=http%3A%2F%2Fhome.local&code=ABCD2345",
        "https://pair?server=http%3A%2F%2Fhome.local&code=ABCD2345",
        "lifttracker://pair?server=ftp%3A%2F%2Fhome.local&code=ABCD2345",
        "lifttracker://pair?server=home.local&code=ABCD2345",
        "lifttracker://pair?server=http%3A%2F%2Fhome.local%40other.example&code=ABCD2345",
        "lifttracker://pair?server=%zz&code=ABCD2345",
        "lifttracker://pair?server=http%3A%2F%2Fa.local&server=http%3A%2F%2Fb.local&code=ABCD2345",
        "lifttracker://pair?server=http%3A%2F%2Fhome.local&code=ABCD2345#x",
    ])
    func malformedLinksGiveNothing(_ link: String) {
        #expect(PairingLink(link) == nil)
    }

    @Test func secretsAreNotPrinted() {
        for value in [Credential.code("ABCD2345"), .token("lt_secret")] {
            #expect(!"\(value) \(String(reflecting: value))".contains("ABCD"))
            #expect(!"\(value) \(String(reflecting: value))".contains("secret"))
        }
        let connected = ClaimResult.connected(token: "lt_secret")
        #expect(!"\(connected) \(String(reflecting: connected))".contains("secret"))
    }

    @Test func answersOfTheClaimAreToldApart() {
        #expect(read(200, #"{"token":"lt_x","user":{"id":"1","name":"Sam"}}"#) == .connected(token: "lt_x"))
        #expect(read(404, #"{"error":"wrong_code","message":"m"}"#) == .wrongCode)
        #expect(read(404, #"{"error":"http_error"}"#) == .serverTooOld)
        #expect(read(404, "<html>") == .serverTooOld)
        #expect(read(405) == .serverTooOld)
        #expect(read(429) == .tooManyAttempts)
        #expect(read(nil) == .unreachable)
        #expect(read(500) == .unexpected(500))
        #expect(read(200, "<html>") == .unexpected(200))
    }

    @Test func theClaimCarriesNoToken() async {
        let transport = FakeTransport()
        transport.answer = #"{"token":"lt_x","user":{"id":"1","name":"Sam"}}"#
        let api = ApiClient(transport: transport)
        let result = await api.claimPairing(server: "http://server:8000/", code: "ABCD2345", label: "iPhone")
        #expect(result == .connected(token: "lt_x"))
        #expect(transport.requests[0].url?.absoluteString == "http://server:8000/api/v1/pairings/claim")
        #expect(transport.requests[0].httpMethod == "POST")
        #expect(transport.requests[0].value(forHTTPHeaderField: "Authorization") == nil)
        #expect(transport.bodies == [#"{"code":"ABCD2345","label":"iPhone"}"#])
        #expect(await api.claimPairing(server: "file:///tmp", code: "ABCD2345", label: "iPhone") == .unreachable)
        #expect(transport.requests.count == 1)
    }
}
