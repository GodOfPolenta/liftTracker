// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.core.model

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class EnumsTest {
    @Test
    fun `keys round trip`() {
        LoadMode.entries.forEach { assertEquals(it, storedEnumOf<LoadMode>(it.key)) }
        EquipmentKind.entries.forEach { assertEquals(it, storedEnumOf<EquipmentKind>(it.key)) }
    }

    @Test
    fun `keys are lower snake case`() {
        val all =
            listOf(
                LoadMode.entries,
                SetType.entries,
                TrackingType.entries,
                SetOrigin.entries,
                SensorConfig.entries,
                SensorRole.entries,
                Side.entries,
                Author.entries,
                EquipmentKind.entries,
                MeasurementKind.entries,
            ).flatten().map { (it as StoredEnum).key }
        all.forEach { assertEquals(it, it.lowercase().replace(Regex("[^a-z_]"), "")) }
    }

    @Test
    fun `unknown key fails`() {
        assertThrows<IllegalArgumentException> { storedEnumOf<LoadMode>("per_foot") }
    }
}
