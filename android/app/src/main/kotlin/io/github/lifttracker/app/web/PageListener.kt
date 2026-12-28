// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.speech.RecognizerIntent
import androidx.activity.ComponentActivity
import androidx.activity.result.ActivityResult
import androidx.activity.result.contract.ActivityResultContracts

/**
 * The page's `listen`: the system's page that turns speech into text, one at a time. The app records nothing.
 * Nothing is kept: after the activity was recreated no page is waiting for the words, and they are dropped.
 * Create it with the activity: it registers a result launcher.
 */
class PageListener(
    activity: ComponentActivity,
) {
    /** Tells the page that asked; set while the system's page is open. */
    private var pending: ((HeardResult, String) -> Unit)? = null

    private val recognizer =
        activity.registerForActivityResult(ActivityResultContracts.StartActivityForResult(), ::heard)

    fun listen(
        language: String?,
        done: (HeardResult, String) -> Unit,
    ) {
        if (pending != null) return
        val intent =
            Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
        languageTag(language)?.let { intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, it) }
        pending = done
        try {
            recognizer.launch(intent)
        } catch (_: ActivityNotFoundException) {
            pending = null
            done(HeardResult.MISSING, "")
        }
    }

    private fun heard(result: ActivityResult) {
        val done = pending ?: return
        pending = null
        val text =
            result.data
                ?.takeIf { result.resultCode == Activity.RESULT_OK }
                ?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
                ?.firstOrNull()
                .orEmpty()
        done(if (text.isBlank()) HeardResult.CLOSED else HeardResult.HEARD, if (text.isBlank()) "" else text)
    }
}
