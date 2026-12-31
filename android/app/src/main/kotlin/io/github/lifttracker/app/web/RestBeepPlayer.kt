// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import io.github.lifttracker.core.sound.RestBeep

/**
 * Starts the beep, as an alarm: heard on vibrate and silent too. Null when it cannot be played; the caller
 * releases the track after [RestBeep.DURATION_MS].
 */
internal fun playRestBeep(): AudioTrack? {
    var track: AudioTrack? = null
    return try {
        val samples = RestBeep.samples()
        val attributes =
            AudioAttributes
                .Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
        val format =
            AudioFormat
                .Builder()
                .setSampleRate(RestBeep.SAMPLE_RATE)
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                .build()
        track =
            AudioTrack
                .Builder()
                .setAudioAttributes(attributes)
                .setAudioFormat(format)
                .setTransferMode(AudioTrack.MODE_STATIC)
                .setBufferSizeInBytes(samples.size * Short.SIZE_BYTES)
                .build()
        check(track.write(samples, 0, samples.size) == samples.size)
        track.play()
        track
    } catch (_: RuntimeException) {
        // No audio output: IllegalState, UnsupportedOperation and the like.
        track?.release()
        null
    }
}
