// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.app.Activity
import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent

/**
 * The workout screen as the launcher icon opens it, so that the icon and the notifications share one task.
 * Screens above it are closed, and it is not created twice.
 */
private fun workoutScreen(context: Context): Intent =
    Intent
        .makeMainActivity(ComponentName(context, WorkoutActivity::class.java))
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)

/** Opens the workout screen from a notification. */
fun openWorkoutScreen(context: Context): PendingIntent =
    PendingIntent.getActivity(context, 0, workoutScreen(context), PendingIntent.FLAG_IMMUTABLE)

/** Opens one of the other screens from its notification, with the workout screen behind it. */
fun openOverWorkoutScreen(
    context: Context,
    screen: Class<out Activity>,
): PendingIntent =
    PendingIntent.getActivities(
        context,
        0,
        arrayOf(workoutScreen(context), Intent(context, screen)),
        PendingIntent.FLAG_IMMUTABLE,
    )
