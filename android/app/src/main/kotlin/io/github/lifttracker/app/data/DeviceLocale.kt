// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.data

import java.util.Locale

/** The language of a new profile: Italian on an Italian phone, else English. */
fun deviceLocale(): String = if (Locale.getDefault().language == "it") "it" else "en"
