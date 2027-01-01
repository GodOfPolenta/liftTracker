// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import io.github.lifttracker.core.watch.NextExercise
import io.github.lifttracker.core.watch.WatchList
import io.github.lifttracker.core.watch.WatchView
import io.github.lifttracker.core.watch.WatchWorkout
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/** How long the button offers to undo, and how long it ignores taps after a confirmation. */
const val UNDO_WINDOW_MS = 4_000L
const val TAP_GUARD_MS = 800L

/** How long "Stop the recording?" waits for an answer. */
const val STOP_QUESTION_MS = 6_000L

/** How old a heart rate may be and still be shown or sent as the current one. */
const val HEART_FRESH_MS = 10_000L

/** How long after its start a timed set keeps the screen on and is redrawn each second in ambient mode. */
const val TIMER_AWAKE_MS = 10 * 60 * 1_000L

private const val MS_PER_S = 1_000L
private const val MS_PER_MIN = 60_000L

/** `sets[].type` of a warm-up set in the snapshot. */
private const val WARMUP_TYPE = "warmup"

enum class UndoButton {
    /** Nothing to undo: the button confirms. */
    NONE,

    /** Shown, but a tap does nothing yet. */
    LOCKED,
    READY,
}

/** The running rest in whole seconds; [leftS] 0 means it has ended. */
data class RestCountdown(
    val leftS: Long,
    val totalS: Long,
    val endMs: Long,
) {
    /** What is left at the last second counted. */
    val fraction: Float get() = if (totalS > 0) leftS.toFloat() / totalS else 0f

    /** What is left at this very moment, for a ring that flows. */
    fun fractionAt(nowMs: Long): Float =
        if (totalS > 0) ((endMs - nowMs).toFloat() / (totalS * MS_PER_S)).coerceIn(0f, 1f) else 0f
}

/** How long until the countdown shows another second, or null when no rest is running. */
fun nextRestChangeMs(
    restEndMs: Long?,
    nowMs: Long,
): Long? {
    val leftMs = (restEndMs ?: return null) - nowMs
    return if (leftMs > 0) (leftMs - 1) % MS_PER_S + 1 else null
}

/** How long until a running time shows another second, or null without one and once it keeps nothing awake. */
fun nextTimerChangeMs(
    startedMs: Long?,
    nowMs: Long,
): Long? {
    val since = nowMs - (startedMs ?: return null)
    if (since >= TIMER_AWAKE_MS) return null
    // Before the start the number counts down, after it up.
    return if (since < 0) (-since - 1) % MS_PER_S + 1 else MS_PER_S - since % MS_PER_S
}

/** The time of a timed set, running or about to. */
data class HeldTimer(
    /** Seconds to the start, 0 once it has started. */
    val leadS: Long,
    /** Whole seconds since the start. */
    val heldS: Long,
    /** Just tapped: the button ignores a second tap. */
    val locked: Boolean,
    val keepScreenOn: Boolean,
)

private fun heldTimer(
    startedMs: Long,
    nowMs: Long,
): HeldTimer {
    val since = nowMs - startedMs
    return HeldTimer(
        leadS = ((-since).coerceAtLeast(0) + MS_PER_S - 1) / MS_PER_S,
        heldS = since.coerceAtLeast(0) / MS_PER_S,
        locked = since + WatchWorkout.TIMER_LEAD_MS in 0 until TAP_GUARD_MS,
        keepScreenOn = since < TIMER_AWAKE_MS,
    )
}

/** The set to do, ready to draw. */
data class SetToDo(
    val workoutId: String,
    val setId: String,
    val exercise: String,
    val label: String,
    val warmup: Boolean,
    val target: String?,
    val weighted: Boolean,
    val loadLabel: String,
    val repsLabel: String,
    val load: Double?,
    val reps: Int?,
    val loadOptions: List<Double?>,
    val repsOptions: List<Int?>,
    val rest: RestCountdown?,
    /** What the reps wheel and the ambient screen show. */
    val shownReps: Int? = reps,
    /** What the load wheel and the ambient screen show. */
    val shownLoad: Double? = load,
    /** The exercise has no reps: none are shown. Otherwise a set is not confirmed without them. */
    val noReps: Boolean = false,
    /** "Superset 1/2"; null for an exercise on its own. */
    val group: String? = null,
    /** Held for a time: started and stopped instead of confirmed. */
    val timed: Boolean = false,
    /** Seconds to hold, null without a goal. */
    val goalS: Int? = null,
    /** Null while not running. */
    val timer: HeldTimer? = null,
    /** A machine session is being recorded for it. */
    val recording: Boolean = false,
    /** Of a set of a cardio exercise, which has its own screen. */
    val cardio: CardioState? = null,
    /** The exercise of the set after this one, when it is another. */
    val next: NextExercise? = null,
    /** The rest is shown with the time left and the values to do, instead of the numbers to change. */
    val resting: Boolean = false,
    /** The numbers were called back during a rest, which returns by itself. */
    val numbersAsked: Boolean = false,
    /** File of the exercise's icon, before the first set of an exercise of which none is done; else null. */
    val picture: String? = null,
    /** The picture is large in the middle now. */
    val pictureUp: Boolean = false,
) {
    fun missingReps(picked: Int?): Boolean = !noReps && picked == null

    /** What a tap on the check mark does, with [picked] reps on the wheel. */
    fun checkTap(picked: Int?): CheckTap =
        when {
            missingReps(picked) -> CheckTap.PICK_REPS
            recording -> CheckTap.ASK_STOP
            else -> CheckTap.CONFIRM
        }
}

enum class CheckTap {
    /** Without reps the set would be empty. */
    PICK_REPS,

    /** Confirming would end the recording: asked first. */
    ASK_STOP,
    CONFIRM,
}

/** "Stop" sits close to where the finger just was: a second touch at once does nothing. */
fun stopTakesTap(sinceAskedMs: Long): Boolean = sinceAskedMs >= TAP_GUARD_MS

/** Everything the workout screen draws. */
data class WorkoutScreenState(
    val hasWorkout: Boolean,
    /** Null with a workout when every set is done. */
    val set: SetToDo?,
    val connected: Boolean,
    val undo: UndoButton,
    val permissionMissing: Boolean = false,
    val error: String? = null,
    /** The current heart rate, or null without a fresh reading. */
    val bpm: Int? = null,
    /** Measuring, but nothing was read for too long: the strap is likely loose. */
    val heartMissing: Boolean = false,
    /** The time of day, as the watch is set to show it. */
    val time: String = "",
    /** The watch offers to finish the workout. */
    val canFinish: Boolean = false,
    val doneSets: Int = 0,
    val totalSets: Int = 0,
    /** Minutes trained, or null when the start is not known. */
    val trainedMin: Long? = null,
    /** "To finish, swipe right", once. */
    val hint: Boolean = false,
    /** Just started from this watch: the button where "Start" was takes no tap yet. */
    val justBegun: Boolean = false,
    /** What is left to say of a workout finished here. Part of the state, so that it changes with the clock. */
    val ended: EndedScreen = EndedScreen.NONE,
    /** "Swipe left to see the exercises", until the list has been opened once. */
    val listHint: Boolean = false,
    /** The list has just closed by itself: the button takes no tap yet. */
    val listJustClosed: Boolean = false,
)

/** How long a hint stands in place of the lines on top. */
const val HINT_MS = 6_000L

/** "18:05", or "6:05" on a watch set to 12 hours: without AM and PM, as its own clock. */
fun timeOfDay(
    nowMs: Long,
    zone: ZoneId,
    hours24: Boolean,
): String =
    DateTimeFormatter.ofPattern(if (hours24) "HH:mm" else "h:mm").format(Instant.ofEpochMilli(nowMs).atZone(zone))

fun undoButton(
    confirmation: Confirmation?,
    view: WatchView?,
    nowElapsedMs: Long,
): UndoButton {
    if (confirmation == null || view == null || confirmation.workoutId != view.workout.id) return UndoButton.NONE
    // While a time runs the button stops it, as while a cardio set is recorded.
    if (WatchWorkout.running(view) != null || cardioRecorded(view)) return UndoButton.NONE
    // The phone or an earlier tap may have unticked it already.
    if (view.workout.sets.none { it.id == confirmation.setId && it.done }) return UndoButton.NONE
    val since = nowElapsedMs - confirmation.atElapsedMs
    return when {
        since >= UNDO_WINDOW_MS -> UndoButton.NONE
        since < TAP_GUARD_MS -> UndoButton.LOCKED
        else -> UndoButton.READY
    }
}

fun workoutScreenState(
    state: WorkoutState,
    nowMs: Long,
    nowElapsedMs: Long,
    time: String = "",
): WorkoutScreenState =
    WorkoutScreenState(
        hasWorkout = state.view != null,
        set =
            state.view
                ?.let { setToDo(it, nowMs, state.turned, state.turnedLoad) }
                ?.let {
                    val resting = showsRest(it, state.numbersSetId)
                    it.copy(resting = resting, numbersAsked = !resting && showsRest(it, null))
                },
        connected = state.connected,
        undo = undoButton(state.confirmation, state.view, nowElapsedMs),
        permissionMissing = state.permissionMissing,
        error = state.error,
        bpm = state.heart?.takeIf { state.view != null && nowElapsedMs - it.atElapsedMs < HEART_FRESH_MS }?.bpm,
        heartMissing = heartMissing(state, nowElapsedMs),
        time = time,
        canFinish = state.view?.canFinish == true,
        doneSets = state.view?.doneSets ?: 0,
        totalSets =
            state.view
                ?.workout
                ?.sets
                ?.size ?: 0,
        trainedMin =
            state.view
                ?.workout
                ?.startedMs
                ?.let { (nowMs - it).coerceAtLeast(0) / MS_PER_MIN },
        hint =
            !state.hintOfList &&
                state.view?.canFinish == true &&
                within(state.hintAtElapsedMs, nowElapsedMs, HINT_MS),
        justBegun = within(state.begunAtElapsedMs, nowElapsedMs, TAP_GUARD_MS),
        ended = endedScreen(state.ended, state.view != null, nowElapsedMs),
        listHint = state.hintOfList && within(state.hintAtElapsedMs, nowElapsedMs, HINT_MS),
        listJustClosed = within(state.listClosedAtElapsedMs, nowElapsedMs, TAP_GUARD_MS),
    )

private fun within(
    sinceElapsedMs: Long?,
    nowElapsedMs: Long,
    spanMs: Long,
): Boolean = sinceElapsedMs != null && nowElapsedMs - sinceElapsedMs < spanMs

/** Counted from the last reading, or from when measuring began if that is later. */
private fun heartMissing(
    state: WorkoutState,
    nowElapsedMs: Long,
): Boolean {
    val since = state.measuringSinceElapsedMs
    if (state.view == null || since == null) return false
    return nowElapsedMs - maxOf(since, state.heart?.atElapsedMs ?: since) >= HEART_FRESH_MS
}

private fun setToDo(
    view: WatchView,
    nowMs: Long,
    turnedReps: TurnedReps?,
    turnedLoad: TurnedLoad?,
): SetToDo? {
    val set = view.current?.let(view.workout.sets::get) ?: return null
    val exercise = view.workout.exercises[set.ex]
    val rest =
        view.restEndMs?.let { end ->
            val leftS = ((end - nowMs).coerceAtLeast(0) + MS_PER_S - 1) / MS_PER_S
            RestCountdown(leftS, maxOf(view.restS.toLong(), leftS), end)
        }
    val handReps = turnedReps?.takeIf { it.setId == set.id && it.planned == set.reps }
    val loadOptions = WatchWorkout.loadOptions(WatchWorkout.loadsOf(view.workout, set), set.load)
    val handLoad = turnedLoad?.takeIf { it.setId == set.id && it.planned == set.load && it.load in loadOptions }
    val timer = set.startedMs?.takeIf { exercise.timed }?.let { heldTimer(it, nowMs) }
    return SetToDo(
        workoutId = view.workout.id,
        setId = set.id,
        exercise = exercise.name,
        label = set.label,
        warmup = set.type == WARMUP_TYPE,
        target = set.target,
        weighted = exercise.weighted,
        loadLabel = exercise.loadLabel,
        repsLabel = exercise.repsLabel,
        load = set.load,
        reps = set.reps,
        loadOptions = loadOptions,
        repsOptions = WatchWorkout.repsOptions(set.reps),
        rest = rest,
        shownReps = if (handReps != null) handReps.reps else set.reps,
        shownLoad = if (handLoad != null) handLoad.load else set.load,
        noReps = exercise.noReps || exercise.timed || exercise.cardio,
        group = exercise.group,
        timed = exercise.timed,
        goalS = set.goalS,
        timer = timer,
        recording = set.recording,
        cardio = if (exercise.cardio) cardioState(set, exercise, nowMs) else null,
        next = WatchList.next(view),
        picture = pictureOf(view, set.ex).takeIf { timer == null },
    )
}
