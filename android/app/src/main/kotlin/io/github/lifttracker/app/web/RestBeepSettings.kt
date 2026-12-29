// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import io.github.lifttracker.app.treadmill.KeyValues

private const val KEY_REST_BEEP = "rest_beep"

/** Whether the phone beeps at the end of a rest, as the page last said; kept between runs of the app. */
class RestBeepSettings(
    private val values: KeyValues,
) {
    val on: Boolean get() = values.get(KEY_REST_BEEP) == "yes"

    /** "yes" is on, anything else off. */
    fun choose(text: String?) = values.set(KEY_REST_BEEP, if (text == "yes") "yes" else "no")
}
