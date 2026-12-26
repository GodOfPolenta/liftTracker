// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.units

import io.github.lifttracker.app.treadmill.MemoryKeyValues
import org.junit.Assert.assertEquals
import org.junit.Test

private const val DELTA = 1e-9

class UnitSystemTest {
    @Test
    fun `metric reads km and km per hour`() {
        assertEquals(2.5, UnitSystem.METRIC.distance(2500.0), DELTA)
        assertEquals(10.8, UnitSystem.METRIC.speed(3.0), DELTA)
    }

    @Test
    fun `imperial reads miles and miles per hour`() {
        assertEquals(1.0, UnitSystem.IMPERIAL.distance(1609.344), DELTA)
        assertEquals(1.0, UnitSystem.IMPERIAL.speed(0.44704), DELTA)
        assertEquals(100.0, UnitSystem.IMPERIAL.climb(30.48), DELTA)
    }

    @Test
    fun `any other text means metric`() {
        assertEquals(UnitSystem.IMPERIAL, UnitSystem.of("imperial"))
        listOf("metric", "Imperial", "", null).forEach { assertEquals(UnitSystem.METRIC, UnitSystem.of(it)) }
    }

    @Test
    fun `the last choice survives a restart`() {
        val values = MemoryKeyValues()
        val settings = UnitSettings(values)
        assertEquals(UnitSystem.METRIC, settings.system.value)
        settings.choose("imperial")
        assertEquals(UnitSystem.IMPERIAL, settings.system.value)
        assertEquals(UnitSystem.IMPERIAL, UnitSettings(values).system.value)
        settings.choose("furlongs")
        assertEquals(UnitSystem.METRIC, UnitSettings(values).system.value)
    }
}
