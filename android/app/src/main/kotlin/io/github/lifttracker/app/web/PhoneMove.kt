// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import io.github.lifttracker.app.sync.SyncStore

/** What the app asks before the phone's data go to a server or a server is left. */
sealed interface PhoneQuestion {
    val host: String

    data class Upload(
        override val host: String,
        val workouts: Int,
        val routines: Int,
        /** The person of the server's page. */
        val name: String,
    ) : PhoneQuestion

    data class Leave(
        override val host: String,
        /** The backup was made right after a sync that worked. */
        val complete: Boolean,
        val unsent: Int,
    ) : PhoneQuestion
}

/**
 * Moving between the phone and a server (docs/app-host.md). The caller checks which page calls; all is on the
 * main thread but [waiting], [state], [readCopy] and [handRead], which wait for the files.
 */
@Suppress("TooManyFunctions")
class PhoneMove(
    private val sync: SyncStore,
    private val copy: PageCopy,
    /** What a server that is left hands to the phone's page. */
    private val hand: PageCopy,
    private val toMain: (() -> Unit) -> Unit,
    /** The server was left: the phone's page is to be shown. */
    private val onLeft: () -> Unit,
) {
    /** The dialog to show, one at a time. */
    var question by mutableStateOf<PhoneQuestion?>(null)
        private set

    private var onAnswer: ((Boolean) -> Unit)? = null
    private var granted = false
    private var leaving = false

    /** The page that asked is gone, and with it what it was allowed to read. */
    fun pageGone() {
        question = null
        onAnswer = null
        granted = false
    }

    fun keep(text: String) {
        sync.markPhoneChanged()
        copy.keep(text)
    }

    /** The phone's page reads its copy; a server's only after a yes. */
    fun mayRead(inApp: Boolean): Boolean = inApp || granted

    fun readCopy(): String = copy.read()

    /** What is on this phone and not yet on the server; null when there is nothing. */
    fun waiting(): CopyCounts? = if (sync.phoneMoved) null else copyCounts(copy.read())?.takeIf { it.hasData }

    /** `phoneState` for a server's page. */
    fun state(): String =
        when {
            !sync.hasPage -> ""
            waiting() != null -> "data"
            else -> "empty"
        }

    fun ask(
        name: String,
        again: Boolean,
        waiting: CopyCounts?,
        tell: (String) -> Unit,
    ) {
        val config = sync.config ?: return
        if (question != null || leaving) return
        if (waiting == null || (sync.phoneAsked && !again)) {
            tell(answeredScript(false))
            return
        }
        val upload =
            PhoneQuestion.Upload(serverHost(config.url), waiting.workouts, waiting.routines, shownName(name))
        show(upload) { yes ->
            if (sync.config != config) return@show
            sync.answerPhone(yes)
            if (yes) granted = true
            tell(answeredScript(yes))
        }
    }

    fun taken() = sync.markPhoneMoved()

    /** [backup] is null when the page gave no JSON object. */
    fun leave(
        backup: String?,
        complete: Boolean,
        tell: (String) -> Unit,
    ) {
        val config = sync.config ?: return
        if (leaving) return
        // What another server left is still to be read: it is not overwritten.
        if (backup == null || !sync.hasPage || sync.handReady) {
            tell(leftScript("failed"))
            return
        }
        if (question != null) {
            tell(leftScript("closed"))
            return
        }
        show(PhoneQuestion.Leave(serverHost(config.url), complete, sync.snapshot.value.unsent)) { yes ->
            if (sync.config != config) return@show
            if (!yes) {
                tell(leftScript("closed"))
                return@show
            }
            leaving = true
            val replace = sync.phoneMoved && complete
            // The server is forgotten only once the file is surely there.
            hand.keep(handText(backup, replace)) { written ->
                toMain {
                    leaving = false
                    when {
                        !written -> tell(leftScript("failed"))
                        // Another server arrived meanwhile: it stays.
                        sync.config == config -> {
                            sync.leaveForPhone()
                            onLeft()
                        }
                    }
                }
            }
        }
    }

    /** The answer of the dialog; dismissed counts as no. */
    fun answer(yes: Boolean) {
        val act = onAnswer
        question = null
        onAnswer = null
        act?.invoke(yes)
    }

    fun handRead(): String = if (sync.handReady) hand.read() else ""

    fun handDone() {
        sync.dropHand()
        hand.keep("")
    }

    private fun show(
        asked: PhoneQuestion,
        answered: (Boolean) -> Unit,
    ) {
        onAnswer = answered
        question = asked
    }
}
