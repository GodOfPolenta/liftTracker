// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.watch

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertFalse
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class WatchCardioTest {
    private val idle = SnapshotSet("a", 0, "1/1", "normal", null, null, null, 60, false)
    private val timed = idle.copy(goalS = 1_800, startedMs = 100_000L)
    private val far = idle.copy(goalM = 3_000.0, recording = true, startedMs = 100_000L)

    private val json =
        """{"schema":"lifttracker.watch/1","new":1,"workout":{"id":"w","name":"Run","extra":[1],""" +
            """"exercises":[{"name":"Run","weighted":false,"count":false,"cardio":true,""" +
            """"distance_label":"mi","distance_unit_m":1609.344}],""" +
            """"sets":[{"id":"a","ex":0,"goal_m":3000,"keep":"me"},{"id":"b","ex":0}]}}"""

    @Test
    fun `the progress of a time goal is in whole seconds since the start`() {
        assertEquals(0f, WatchCardio.progress(timed, 100_999L))
        assertEquals(0.5f, WatchCardio.progress(timed, 1_000_000L))
        assertEquals(1f, WatchCardio.progress(timed, 9_000_000L))
        assertFalse(WatchCardio.reached(timed, 1_899_999L))
        assertTrue(WatchCardio.reached(timed, 1_900_000L))
        // A recording of an older phone app: the time is not known.
        assertNull(WatchCardio.progress(idle.copy(goalS = 60, recording = true), 1_000L))
        assertTrue(WatchCardio.running(idle.copy(recording = true)))
        assertFalse(WatchCardio.running(idle))
    }

    @Test
    fun `the progress of a distance goal needs the distance`() {
        assertNull(WatchCardio.progress(far, 200_000L))
        assertEquals(0.5f, WatchCardio.progress(far.copy(distanceM = 1_500.0), 200_000L))
        assertTrue(WatchCardio.reached(far.copy(distanceM = 3_001.0), 200_000L))
        assertNull(WatchCardio.progress(idle, 0))
    }

    @Test
    fun `a time goal counts before a distance goal`() {
        val both = timed.copy(goalM = 1_000.0, distanceM = 2_000.0)
        assertEquals(0f, WatchCardio.progress(both, 100_000L))
        assertFalse(WatchCardio.distanceGoalDue(both, signalled = false))
    }

    @Test
    fun `a distance goal is signalled once, at or beyond it`() {
        assertFalse(WatchCardio.distanceGoalDue(far, signalled = false))
        assertFalse(WatchCardio.distanceGoalDue(far.copy(distanceM = 2_999.0), signalled = false))
        assertTrue(WatchCardio.distanceGoalDue(far.copy(distanceM = 3_000.0), signalled = false))
        assertFalse(WatchCardio.distanceGoalDue(far.copy(distanceM = 3_100.0), signalled = true))
    }

    @Test
    fun `a cardio time signals at the goal and not at the start`() {
        assertEquals(listOf(61_000L), WatchWorkout.signalTimes(1_000L, 60, atStart = false))
        assertEquals(emptyList<Long>(), WatchWorkout.signalTimes(1_000L, null, atStart = false))
        assertEquals(61_000L, WatchWorkout.nextSignalMs(1_000L, 60, 500L, atStart = false))
    }

    @Test
    fun `the new fields are read, and absent in an older phone app`() {
        val workout = requireNotNull(WatchSnapshot.parse(json)?.workout)
        val exercise = workout.exercises.single()
        assertEquals(
            listOf(true, "mi", 1_609.344),
            listOf(exercise.cardio, exercise.distanceLabel, exercise.distanceUnitM),
        )
        assertEquals(3_000.0, workout.sets.first().goalM)
        assertNull(workout.sets.first().distanceM)
        val old =
            """{"schema":"lifttracker.watch/1","workout":{"id":"w","exercises":[{"name":"X"}],""" +
                """"sets":[{"id":"a","ex":0}]}}"""
        val before = requireNotNull(WatchSnapshot.parse(old)?.workout)
        assertFalse(before.exercises.single().cardio)
        assertNull(before.sets.single().goalM)
    }

    @Test
    fun `the distance is added to its set only, keeping what is unknown`() {
        val added = WatchCardio.withDistance(json, "w", "a", 1_234.0)
        val sets = requireNotNull(WatchSnapshot.parse(added)?.workout).sets
        assertEquals(listOf(1_234.0, null), sets.map { it.distanceM })
        assertTrue(""""distance_m":1234""" in added)
        assertTrue(""""new":1""" in added && """"extra":[1]""" in added && """"keep":"me"""" in added)
    }

    @Test
    fun `without a distance or for another workout or set the snapshot is as it was`() {
        assertEquals(json, WatchCardio.withDistance(json, "w", "a", null))
        assertEquals(json, WatchCardio.withDistance(json, "other", "a", 5.0))
        assertEquals(json, WatchCardio.withDistance(json, "w", "other", 5.0))
        val none = """{"schema":"lifttracker.watch/1","workout":null}"""
        assertEquals(none, WatchCardio.withDistance(none, "w", "a", 5.0))
        assertEquals("no", WatchCardio.withDistance("no", "w", "a", 5.0))
    }

    @Test
    fun `a workout started on the watch and the routines keep the cardio fields`() {
        val routines =
            """{"schema":"lifttracker.watch-routines/1","made_ms":1,"routines":[{"about":"a","workout":""" +
                json.substringAfter(""""workout":""").dropLast(1) + """}],"days":{}}"""
        val routine = requireNotNull(WatchRoutines.parse(routines)).routines.single()
        var next = 0
        val begun = OwnWorkout.copy(routine, "watch", 5_000L) { "id${next++}" }
        val stored = requireNotNull(WatchSnapshot.parse(begun.snapshot)?.workout)
        assertEquals("mi", stored.exercises.single().distanceLabel)
        assertTrue(stored.exercises.single().cardio)
        assertEquals(3_000.0, stored.sets.first().goalM)
    }
}
