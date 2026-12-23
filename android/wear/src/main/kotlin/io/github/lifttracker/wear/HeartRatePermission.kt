// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.Manifest
import android.os.Build

private const val READ_HEART_RATE = "android.permission.health.READ_HEART_RATE"
private const val HEALTH_PERMISSION_SDK = 36

/** What reading the heart rate sensor needs on this watch. */
val heartRatePermission =
    if (Build.VERSION.SDK_INT >= HEALTH_PERMISSION_SDK) READ_HEART_RATE else Manifest.permission.BODY_SENSORS
