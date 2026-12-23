// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import io.github.lifttracker.core.watch.WatchView
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

/** The set confirmed last on this watch, which the button can still undo for a moment. */
data class Confirmation(
    val workoutId: String,
    val setId: String,
    /** `elapsedRealtime` of the tap. */
    val atElapsedMs: Long,
)

/** The reps counted so far for the set to do. */
data class CountedReps(
    val setId: String,
    val reps: Int,
)

/** The reps the person turned to by hand, which proposals no longer move. */
data class TurnedReps(
    val setId: String,
    /** The reps of the set when they were turned: a new value from the phone replaces the hand's. */
    val planned: Int?,
    val reps: Int?,
)

/** The load the person turned to by hand, kept while the workout screen is not drawn. */
data class TurnedLoad(
    val setId: String,
    /** The load of the set when it was turned: a new value from the phone replaces the hand's. */
    val planned: Double?,
    val load: Double?,
)

data class WorkoutState(
    val view: WatchView? = null,
    /** A phone is subscribed to the events. */
    val connected: Boolean = false,
    val confirmation: Confirmation? = null,
    /** The user did not allow nearby devices. */
    val permissionMissing: Boolean = false,
    val error: String? = null,
    /** The heart rate read last, while measuring. */
    val heart: HeartReading? = null,
    /** Since when (`elapsedRealtime`) the heart rate sensor is registered, or null. */
    val measuringSinceElapsedMs: Long? = null,
    val counted: CountedReps? = null,
    val turned: TurnedReps? = null,
    val turnedLoad: TurnedLoad? = null,
)

/** State shared by [WorkoutService] and [WorkoutActivity] (same process). */
object WorkoutStatus {
    private val _state = MutableStateFlow(WorkoutState())
    val state: StateFlow<WorkoutState> = _state.asStateFlow()

    /** Set by the activity; the service reads it to decide when to stop. */
    @Volatile
    var screenOpen = false

    fun update(transform: (WorkoutState) -> WorkoutState) = _state.update(transform)
}
