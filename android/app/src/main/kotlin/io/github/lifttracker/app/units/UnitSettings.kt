// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.units

import io.github.lifttracker.app.treadmill.KeyValues
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.Locale

private const val KEY_UNITS = "unit_system"

/** The last unit system the page said, kept between runs of the app. */
class UnitSettings(
    private val values: KeyValues,
) {
    private val current = MutableStateFlow(UnitSystem.of(values.get(KEY_UNITS)))

    val system: StateFlow<UnitSystem> = current.asStateFlow()

    fun choose(text: String?) {
        val chosen = UnitSystem.of(text)
        values.set(KEY_UNITS, chosen.name.lowercase(Locale.ROOT))
        current.value = chosen
    }
}
