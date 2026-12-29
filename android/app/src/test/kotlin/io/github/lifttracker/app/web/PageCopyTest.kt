// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class PageCopyTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val file by lazy { File(folder.root, "copy.json") }
    private val copy by lazy { PageCopy(file) }

    @Test
    fun nothingKeptIsAnEmptyText() {
        assertEquals("", copy.read())
    }

    @Test
    fun aReadSeesTheWriteAskedJustBefore() {
        val large = "à".repeat(3_000_000)
        copy.keep("first")
        copy.keep(large)
        assertEquals(large, copy.read())
        copy.keep("last")
        assertEquals("last", copy.read())
        assertEquals(listOf("copy.json"), folder.root.list()?.toList())
    }

    @Test
    fun theCopyStaysForTheNextStart() {
        copy.keep("kept")
        copy.read()
        assertEquals("kept", PageCopy(file).read())
    }

    @Test
    fun anEmptyTextDeletesTheCopy() {
        copy.keep("kept")
        copy.keep("")
        assertEquals("", copy.read())
        assertFalse(file.exists())
    }

    @Test
    fun aFailedWriteLeavesTheCopyBefore() {
        copy.keep("kept")
        copy.read()
        // The temporary file cannot be written where a folder is.
        folder.newFolder("copy.json.tmp").resolve("inside").writeText("x")
        var written: Boolean? = null
        copy.keep("new") { written = it }
        assertEquals("kept", copy.read())
        assertEquals(false, written)
    }
}
