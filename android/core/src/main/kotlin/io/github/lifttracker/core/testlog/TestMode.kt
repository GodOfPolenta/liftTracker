// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.testlog

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.io.File

/**
 * The switch of the test mode. [log] is null while it is off, or without a [folder]: who writes checks
 * only that.
 */
class TestMode(
    val folder: File?,
    initiallyOn: Boolean,
    private val remember: (Boolean) -> Unit,
    /** A log with its first line written. */
    private val open: (File) -> TestLog,
) {
    private val _enabled = MutableStateFlow(initiallyOn)
    val enabled: StateFlow<Boolean> = _enabled.asStateFlow()

    @Volatile
    var log: TestLog? = if (initiallyOn) folder?.let(open) else null
        private set

    fun setEnabled(on: Boolean) {
        if (on == _enabled.value) return
        remember(on)
        _enabled.value = on
        if (on) {
            log = folder?.let(open)
        } else {
            val closing = log
            log = null
            closing?.close()
        }
    }

    fun files(): List<File> = folder?.let(TestLog::files).orEmpty()

    /** Removes the files; waits for the disk. */
    fun delete() {
        val open = log
        if (open != null) open.delete() else folder?.let(TestLog::delete)
    }
}
