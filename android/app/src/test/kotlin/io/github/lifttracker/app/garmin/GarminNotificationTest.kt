// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.garmin

import io.github.lifttracker.app.MainActivity
import org.junit.Assert.assertEquals
import org.junit.Test

class GarminNotificationTest {
    @Test
    fun aTapWhileAWatchAsksOpensTheWatchSettings() {
        assertEquals(MainActivity.ACTION_OPEN_WATCH, garminTapAction(GarminState.Asking("0042")))
    }

    @Test
    fun aTapOtherwiseOpensTheWorkout() {
        listOf(GarminState.Off, GarminState.Waiting, GarminState.Connected, GarminState.PortTaken).forEach {
            assertEquals(MainActivity.ACTION_OPEN_WORKOUT, garminTapAction(it))
        }
    }
}
