// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import io.github.lifttracker.app.sync.MemoryPreferences
import io.github.lifttracker.app.sync.PHONE_PAGE_URL
import io.github.lifttracker.app.sync.SyncStore
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

private const val BACKUP = """{"schema":"lifttracker.backup/1","workouts":[{"n":"à \\\" }"}],"routines":[]}"""
private const val SERVER = "https://server.local:8443"

@Suppress("TooManyFunctions")
class PhoneMoveTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val prefs = MemoryPreferences()
    private val sync = SyncStore(prefs).apply { saveConfig(SERVER, "lt_x") }
    private val copy by lazy { PageCopy(File(folder.root, "copy.json")) }
    private val hand by lazy { PageCopy(File(folder.root, "hand.json")) }
    private val told = mutableListOf<String>()
    private var left = 0
    private val move by lazy { PhoneMove(sync, copy, hand, toMain = { it() }, onLeft = { left++ }) }

    private fun ask(again: Boolean = false) = move.ask("Alex", again, move.waiting(), told::add)

    /** The write and what follows it are done once a later read answers. */
    private fun leave(
        complete: Boolean = true,
        yes: Boolean = true,
    ) {
        move.leave(BACKUP, complete, told::add)
        move.answer(yes)
        hand.read()
    }

    private fun upload() {
        move.keep(BACKUP)
        ask()
        move.answer(true)
        move.taken()
    }

    @Test
    fun onlyACopyWithSomethingIsData() {
        assertEquals("empty", move.state())
        move.keep("""{"workouts":[],"profile":{"a":1}}""")
        assertEquals("empty", move.state())
        move.keep("not json")
        assertEquals("empty", move.state())
        move.keep("""{"measurements":[{}]}""")
        assertEquals("data", move.state())
        assertEquals(CopyCounts(2, 1, 0), copyCounts("""{"workouts":[{},{}],"routines":[{}]}"""))
    }

    @Test
    fun anAppWithoutThePageHasNoState() {
        assertEquals("", PhoneMove(SyncStore(prefs, hasPage = false), copy, hand, { it() }, {}).state())
    }

    @Test
    fun theUploadIsAskedOnceAndTheCopyReadOnlyAfterAYes() {
        move.keep(BACKUP)
        ask()
        assertEquals(PhoneQuestion.Upload("server.local", 1, 0, "Alex"), move.question)
        assertEquals(false, move.mayRead(inApp = false))
        move.answer(false)
        assertEquals(false, move.mayRead(inApp = false))
        ask()
        assertNull(move.question)
        ask(again = true)
        move.answer(true)
        assertEquals(true, move.mayRead(inApp = false))
        assertEquals(listOf(answeredScript(false), answeredScript(false), answeredScript(true)), told)
        move.pageGone()
        assertEquals(false, move.mayRead(inApp = false))
    }

    @Test
    fun takenIsBelievedOnlyAfterAYesAlsoAfterARestart() {
        move.keep(BACKUP)
        move.taken()
        assertEquals("data", move.state())
        ask()
        move.answer(true)
        SyncStore(prefs).markPhoneMoved()
        assertEquals("empty", move.state())
    }

    @Test
    fun aChangeOfThePhonesDataOrOfTheConnectionUndoesTheMove() {
        upload()
        sync.saveConfig(SERVER, "lt_x")
        assertEquals(true, sync.phoneMoved)
        move.keep(BACKUP)
        assertEquals(false, sync.phoneMoved)
        move.taken()
        sync.saveConfig(SERVER, "lt_y")
        assertEquals(false, sync.phoneMoved)
        assertEquals(false, sync.phoneAsked)
        move.taken()
        assertEquals(false, sync.phoneMoved)
        upload()
        sync.clearConfig()
        assertEquals(false, sync.phoneMoved)
        assertEquals(false, sync.phoneAsked)
    }

    @Test
    fun leavingAlwaysHasAPageAndHandsTheBackupOver() {
        val urls = mutableListOf<String?>()
        sync.keepUnsent(2)
        move.leave(BACKUP, true, told::add)
        assertEquals(PhoneQuestion.Leave("server.local", true, 2), move.question)
        assertEquals("", move.handRead())
        urls += sync.snapshot.value.pageUrl
        move.answer(true)
        hand.read()
        urls += sync.snapshot.value.pageUrl
        assertEquals(listOf(SERVER, PHONE_PAGE_URL), urls)
        assertEquals(1, left)
        assertEquals("""{"replace":false,"backup":$BACKUP}""", move.handRead())
        move.handDone()
        assertEquals("", move.handRead())
        assertEquals("", hand.read())
    }

    @Test
    fun itReplacesOnlyWithMovedDataAndACompleteBackup() {
        upload()
        leave(complete = false)
        assertEquals(handText(BACKUP, false), move.handRead())
        move.handDone()
        sync.saveConfig(SERVER, "lt_x")
        upload()
        leave()
        assertEquals(handText(BACKUP, true), move.handRead())
    }

    @Test
    fun whatAnEarlierServerLeftIsNotOverwritten() {
        leave(complete = false)
        sync.saveConfig(SERVER, "lt_x")
        leave()
        assertEquals(listOf(leftScript("failed")), told)
        assertEquals(SERVER, sync.config?.url)
        assertEquals(handText(BACKUP, false), move.handRead())
    }

    @Test
    fun aNoLeavesEverything() {
        leave(yes = false)
        assertEquals(listOf(leftScript("closed")), told)
        assertEquals(SERVER, sync.config?.url)
        assertEquals("", hand.read())
    }

    @Test
    fun aFileThatCannotBeWrittenChangesNothing() {
        folder.newFolder("hand.json.tmp").resolve("inside").writeText("x")
        leave()
        assertEquals(listOf(leftScript("failed")), told)
        assertEquals(SERVER, sync.config?.url)
        assertEquals(0, left)
        assertEquals("", move.handRead())
    }

    @Test
    fun onlyAJsonObjectIsABackup() {
        assertEquals(true, isJsonObject(BACKUP))
        assertEquals(false, isJsonObject("[]"))
        assertEquals(false, isJsonObject("{\"a\":"))
        move.leave(null, true, told::add)
        assertNull(move.question)
        assertEquals(listOf(leftScript("failed")), told)
    }

    @Test
    fun theNameOfThePageIsCutAndCleaned() {
        assertEquals("ab", shownName(" a\n\u202Eb "))
        assertEquals(60, shownName("x".repeat(500)).length)
    }
}
