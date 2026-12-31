// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.sound

import kotlin.math.PI
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

private const val PULSE_MS = 180
private const val GAP_MS = 120

/** Rise and fall of each pulse, so that it does not click. */
private const val FADE_MS = 8
private const val PITCH_HZ = 1760.0
private const val PEAK = 0.95 * Short.MAX_VALUE
private const val MS_PER_S = 1000

/** The beep at the end of a rest, the same on phone and watch: two short pulses, 16-bit mono PCM. */
object RestBeep {
    const val SAMPLE_RATE = 44_100
    const val DURATION_MS = 2 * PULSE_MS + GAP_MS

    fun samples(): ShortArray {
        val pulse = pulse()
        return pulse + ShortArray(count(GAP_MS)) + pulse
    }

    private fun pulse(): ShortArray {
        val size = count(PULSE_MS)
        val fade = count(FADE_MS)
        return ShortArray(size) { i ->
            val gain = min(min(i, size - 1 - i), fade).toDouble() / fade
            (PEAK * gain * sin(2 * PI * PITCH_HZ * i / SAMPLE_RATE)).roundToInt().toShort()
        }
    }

    private fun count(ms: Int) = SAMPLE_RATE * ms / MS_PER_S
}
