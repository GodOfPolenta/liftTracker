// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.data

import io.github.lifttracker.app.db.UserEntity
import io.github.lifttracker.core.model.Sex
import io.github.lifttracker.core.model.UnitSystem
import io.github.lifttracker.core.model.User
import io.github.lifttracker.core.model.storedEnumOf

fun UserEntity.toDomain(): User =
    User(
        id = id,
        displayName = displayName,
        locale = locale,
        unitSystem = storedEnumOf<UnitSystem>(unitSystem),
        birthYear = birthYear,
        sex = sex?.let { storedEnumOf<Sex>(it) },
        heightM = heightM,
        goals = goals,
        limitations = limitations,
        weeklyAvailabilityJson = weeklyAvailability,
        externalActivities = externalActivities,
        preferencesJson = preferences,
    )

fun User.toEntity(
    createdAt: Long,
    updatedAt: Long,
): UserEntity =
    UserEntity(
        id = id,
        displayName = displayName,
        locale = locale,
        unitSystem = unitSystem.key,
        birthYear = birthYear,
        sex = sex?.key,
        heightM = heightM,
        goals = goals,
        limitations = limitations,
        weeklyAvailability = weeklyAvailabilityJson,
        externalActivities = externalActivities,
        preferences = preferencesJson,
        createdAt = createdAt,
        updatedAt = updatedAt,
    )
