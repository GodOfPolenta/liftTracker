// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import io.github.lifttracker.core.watch.WatchRoutines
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

/** The reps the person turned to by hand, kept while the workout screen is not drawn. */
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
    val turned: TurnedReps? = null,
    val turnedLoad: TurnedLoad? = null,
    /** The set whose numbers were asked for during its rest. */
    val numbersSetId: String? = null,
    /** The service has read what is stored: before that nothing is known about routines. */
    val loaded: Boolean = false,
    val routines: WatchRoutines? = null,
    /** Ids of the prepared workouts started since the list was made. */
    val begun: Set<String> = emptySet(),
    /** The workout finished from this watch, until the screen has said so. */
    val ended: EndedHere? = null,
    /** Since when (`elapsedRealtime`) a hint is shown: at most one in a workout. */
    val hintAtElapsedMs: Long? = null,
    /** Id of the workout it was shown for. */
    val hintWorkout: String? = null,
    /** The hint is the one on the list, not the one on how to finish. */
    val hintOfList: Boolean = false,
    /** When (`elapsedRealtime`) the list of the workout closed by itself. */
    val listClosedAtElapsedMs: Long? = null,
    /** When (`elapsedRealtime`) a workout was started here: the button under the finger waits a moment. */
    val begunAtElapsedMs: Long? = null,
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
