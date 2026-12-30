// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import org.junit.Assert.assertEquals
import org.junit.Test

class WatchScreensTest {
    private val none = WorkoutScreenState(false, null, false, UndoButton.NONE)
    private val workout = none.copy(hasWorkout = true, canFinish = true)

    private fun screen(
        state: WorkoutScreenState = none,
        ambient: Boolean = false,
        asked: Boolean = false,
        ended: EndedScreen = EndedScreen.NONE,
        routine: RoutineNav? = null,
        loaded: Boolean = true,
    ) = watchScreen(ambient, state.copy(ended = ended), asked, routine, loaded)

    @Test
    fun aWorkoutComesBeforeEverythingAndTheQuestionNeedsFinishing() {
        assertEquals(WatchScreen.WORKOUT, screen(workout, routine = RoutineNav()))
        assertEquals(WatchScreen.QUESTION, screen(workout, asked = true))
        assertEquals(WatchScreen.WORKOUT, screen(workout.copy(canFinish = false), asked = true))
        assertEquals(WatchScreen.WORKOUT, screen(none.copy(permissionMissing = true)))
    }

    @Test
    fun withoutAWorkoutTheRoutinesOrWhatWasFinished() {
        assertEquals(WatchScreen.ROUTINE, screen(routine = RoutineNav()))
        assertEquals(WatchScreen.LIST, screen(routine = RoutineNav(listOpen = true)))
        assertEquals(WatchScreen.ROUTINE, screen(routine = RoutineNav(listOpen = true, picked = "a")))
        assertEquals(WatchScreen.NO_ROUTINES, screen())
        assertEquals(WatchScreen.BLANK, screen(loaded = false))
        assertEquals(WatchScreen.BLANK, screen(ended = EndedScreen.WAITING, routine = RoutineNav()))
        assertEquals(WatchScreen.SAVED, screen(ended = EndedScreen.SAVED, routine = RoutineNav()))
    }

    @Test
    fun withTheWristDownThereIsNoQuestion() {
        assertEquals(WatchScreen.AMBIENT_WORKOUT, screen(workout, ambient = true, asked = true))
        assertEquals(WatchScreen.AMBIENT_IDLE, screen(ambient = true, routine = RoutineNav(listOpen = true)))
    }
}
