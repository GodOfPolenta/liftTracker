// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

private final class Lines: @unchecked Sendable {
    var all: [String] = []
}

struct TestLogTests {
    private let folder = temporaryFolder()
    private let clock = TestClock(nanos: { 7 }, millis: { 9 }, stamp: { "20260102-030405" })
    private var events: URL { folder.appendingPathComponent("events-20260102-030405.jsonl") }

    private func text(_ file: URL) -> String { (try? String(contentsOf: file, encoding: .utf8)) ?? "" }

    private func names() -> [String] { TestLog.files(folder).map(\.lastPathComponent) }

    @Test func anEventIsALineOfJsonWithNsMsAndType() {
        let lines = Lines()
        let log = TestLog(folder: folder, clock: clock, sink: { lines.all.append($0) })
        log.event("message", [("json", .string("a \"b\"\nc"))])
        log.flush()
        #expect(text(events) == lines.all[0] + "\n")
        #expect(lines.all == [#"{"ns":7,"ms":9,"type":"message","json":"a \"b\"\nc"}"#])
        log.close()
    }

    @Test func startAndErrorLines() {
        let log = TestLog(folder: folder, clock: clock)
        log.start(version: "1.0", device: "iPhone", sdk: "17.4")
        (log as EventLogging).error(where: "healthkit", message: "no")
        log.event("x", [("a", .int(1)), ("b", .double(1.5)), ("c", .bool(true)), ("d", .null)])
        log.flush()
        #expect(text(events).split(separator: "\n").map(String.init) == [
            #"{"ns":7,"ms":9,"type":"start","version":"1.0","device":"iPhone","sdk":"17.4"}"#,
            #"{"ns":7,"ms":9,"type":"error","where":"healthkit","message":"no"}"#,
            #"{"ns":7,"ms":9,"type":"x","a":1,"b":1.5,"c":true,"d":null}"#,
        ])
        log.close()
    }

    @Test func motionRowsFollowTheHeader() {
        let log = TestLog(folder: folder, clock: clock)
        log.motion(ns: 2, gyroNs: 1, values: [0.1, 1, 9.8, 0, -0.5, 2])
        log.flush()
        let file = folder.appendingPathComponent("motion-20260102-030405.csv")
        #expect(text(file) == "ns,gyro_ns,ax,ay,az,gx,gy,gz\n2,1,0.1,1.0,9.8,0.0,-0.5,2.0\n")
        log.motion(ns: 3, gyroNs: 1, values: [0])
        log.motionStop()
        log.flush()
        #expect(text(file).hasSuffix("\n3,1,0.0\n"))
        #expect(names() == ["motion-20260102-030405.csv"])
        log.close()
    }

    @Test func onlyTheNewestFilesAreKept() throws {
        for index in 0..<(TestLog.maxFiles + 5) {
            let name = String(format: "events-20250101-000%03d.jsonl", index)
            try "x".write(to: folder.appendingPathComponent(name), atomically: false, encoding: .utf8)
        }
        let log = TestLog(folder: folder, clock: clock)
        log.event("start", [])
        log.flush()
        #expect(names().count == TestLog.maxFiles)
        #expect(names().first == "events-20260102-030405.jsonl")
        #expect(!names().contains("events-20250101-000000.jsonl"))
        log.close()
    }

    @Test func nothingIsWrittenPastTheLimit() {
        let log = TestLog(folder: folder, clock: clock, maxBytes: 10)
        log.event("start", [])
        log.flush()
        #expect(text(events) == "")
        log.close()
    }

    @Test func aWriteFailureDoesNotThrow() throws {
        let notAFolder = folder.appendingPathComponent("file")
        try "x".write(to: notAFolder, atomically: false, encoding: .utf8)
        let log = TestLog(folder: notAFolder, clock: clock)
        log.event("start", [])
        log.flush()
        log.close()
        log.event("after", [])
        log.flush()
        #expect(text(notAFolder) == "x")
    }

    @Test func switchedOffNothingIsWritten() {
        let clock = clock
        let mode = TestMode(folder: folder, initiallyOn: false, remember: { _ in }) {
            TestLog(folder: $0, clock: clock)
        }
        #expect(mode.log == nil)
        #expect(mode.files().isEmpty)
        mode.setEnabled(true)
        mode.log?.event("start", [])
        mode.log?.flush()
        #expect(mode.files().count == 1)
        mode.setEnabled(false)
        #expect(mode.log == nil)
        mode.delete()
        #expect(mode.files().isEmpty)
    }

    @Test func aFileOfTheWatchStaysApart() throws {
        let other = temporaryFolder()
        let watch = other.appendingPathComponent("events-20260102-030405.jsonl")
        try "w\n".write(to: watch, atomically: false, encoding: .utf8)
        let log = TestLog(folder: folder, clock: clock)
        log.event("start", [])
        log.importWatchFile(watch)
        log.importWatchFile(watch)
        let motion = other.appendingPathComponent("motion-20260102-030406.csv")
        try "m\n".write(to: motion, atomically: false, encoding: .utf8)
        log.importWatchFile(motion)
        #expect(Set(names()) == ["motion-20260102-030406-watch.csv", "events-20260102-030405.jsonl", "events-20260102-030405-watch.jsonl"])
        log.close()
    }

    @Test func severalFilesBecomeOneZip() throws {
        #expect(ZipWriter.crc32(Data("123456789".utf8)) == 0xCBF4_3926)
        let one = folder.appendingPathComponent("one.jsonl")
        let two = folder.appendingPathComponent("two.jsonl")
        try "first\n".write(to: one, atomically: false, encoding: .utf8)
        try "".write(to: two, atomically: false, encoding: .utf8)
        let target = folder.appendingPathComponent("all.zip")
        try ZipWriter.zip([one, two, folder.appendingPathComponent("missing")], to: target)
        #if os(Linux) || os(macOS)
        let unzip = Process()
        unzip.executableURL = URL(fileURLWithPath: "/usr/bin/unzip")
        unzip.arguments = ["-q", target.path, "-d", folder.appendingPathComponent("out").path]
        try unzip.run()
        unzip.waitUntilExit()
        #expect(unzip.terminationStatus == 0)
        #expect(text(folder.appendingPathComponent("out/one.jsonl")) == "first\n")
        #expect(FileManager.default.fileExists(atPath: folder.appendingPathComponent("out/two.jsonl").path))
        #endif
    }
}
