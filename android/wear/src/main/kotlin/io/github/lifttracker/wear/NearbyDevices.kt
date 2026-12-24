// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager

/** What the workout service needs to advertise and serve the phone. */
fun nearbyDevicesAllowed(context: Context): Boolean =
    listOf(Manifest.permission.BLUETOOTH_ADVERTISE, Manifest.permission.BLUETOOTH_CONNECT)
        .all { context.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }
