// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.data

import io.github.lifttracker.core.model.Sex
import io.github.lifttracker.core.model.UnitSystem
import io.github.lifttracker.core.model.User
import org.junit.Assert.assertEquals
import org.junit.Test

class MappersTest {
    @Test
    fun userRoundTripsThroughTheEntity() {
        val user =
            User(
                id = "0193",
                displayName = "Athlete",
                locale = "en",
                unitSystem = UnitSystem.IMPERIAL,
                birthYear = 1990,
                sex = Sex.OTHER,
                heightM = 1.8,
            )
        val entity = user.toEntity(createdAt = 1, updatedAt = 2)
        assertEquals("imperial", entity.unitSystem)
        assertEquals("other", entity.sex)
        assertEquals(user, entity.toDomain())
    }
}
