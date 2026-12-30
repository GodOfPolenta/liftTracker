// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent

/** The system's list of apps to send [text] to. */
fun shareText(
    context: Context,
    text: String,
) {
    val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
    try {
        context.startActivity(Intent.createChooser(send, null))
    } catch (_: ActivityNotFoundException) {
        // No list to show: nothing happens, and the page does not learn it either way.
    }
}
