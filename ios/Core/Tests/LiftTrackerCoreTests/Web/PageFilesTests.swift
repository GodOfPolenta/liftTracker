// SPDX-License-Identifier: AGPL-3.0-or-later
import Foundation
import Testing
@testable import LiftTrackerCore

struct PageFilesTests {
    @Test func aPlainNameStays() {
        #expect(safeFileName("lifttracker-2026-12-27.json") == "lifttracker-2026-12-27.json")
    }

    @Test func noPathAndNoHiddenFile() {
        #expect(safeFileName("../../a\\b.json") == "_.._a_b.json")
        #expect(safeFileName(" a:b\n.json ") == "a_b_.json")
    }

    @Test(arguments: ["", "  ", ".."])
    func anEmptyNameGetsOne(_ name: String) {
        #expect(safeFileName(name) == "lifttracker.json")
    }

    @Test func aLongNameKeepsItsExtension() {
        let long = String(repeating: "a", count: 300)
        #expect(safeFileName(long + ".json") == String(repeating: "a", count: 95) + ".json")
        #expect(safeFileName(long).count == 100)
        #expect(safeFileName("a." + long).count == 100)
    }

    @Test func thePageIsToldInItsWords() {
        #expect(SaveResult.saved.script.contains("LiftTrackerFiles.saved('saved')"))
        #expect(SaveResult.closed.script.contains("('closed')") && SaveResult.failed.script.contains("('failed')"))
    }

    @Test func theCopyIsReplacedAndDeleted() throws {
        let folder = temporaryFolder()
        defer { try? FileManager.default.removeItem(at: folder) }
        let copy = PageCopy(folder: folder)
        #expect(copy.read() == "")
        try copy.keep("")
        try copy.keep(#"{"a":"è 1"}"#)
        #expect(PageCopy(folder: folder).read() == #"{"a":"è 1"}"#)
        try copy.keep("{}")
        #expect(copy.read() == "{}")
        try copy.keep("")
        #expect(copy.read() == "")
    }

    @Test func aCopyThatCannotBeWrittenIsAnError() throws {
        // A file where the folder should be.
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try Data().write(to: file)
        defer { try? FileManager.default.removeItem(at: file) }
        #expect(throws: (any Error).self) { try PageCopy(folder: file).keep("{}") }
    }
}
