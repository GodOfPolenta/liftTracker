// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.content.Intent
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.SwitchButton
import androidx.wear.compose.material3.Text
import io.github.lifttracker.core.testlog.TestMode

/** The other uses of the watch: heart rate strap and, in test mode, sensor. */
class MoreActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { LiftTrackerWearTheme { MoreScreen() } }
    }
}

@Composable
private fun MoreScreen() {
    val context = LocalContext.current
    Column(
        modifier =
            Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 24.dp, vertical = 32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(stringResource(R.string.workout_more), style = MaterialTheme.typography.titleMedium)
        Button(
            onClick = { context.startActivity(Intent(context, HeartRateActivity::class.java)) },
            modifier = Modifier.fillMaxWidth(),
        ) { Text(stringResource(R.string.hr_app_name)) }
        OpenWithWorkoutSwitch()
        WearTestMode.mode?.let { TestModeSwitch(it) }
    }
}

@Composable
private fun OpenWithWorkoutSwitch() {
    val context = LocalContext.current
    val store = remember { WorkoutStore(context) }
    var on by remember { mutableStateOf(store.openWithWorkout) }
    // Only adb can allow it on Wear OS 4 and later. Without it a notification calls.
    val opensAlone = Settings.canDrawOverlays(context)
    val title = if (opensAlone) R.string.open_with_workout_title else R.string.open_with_workout_notice_title
    val description = if (opensAlone) R.string.open_with_workout_desc else R.string.open_with_workout_notice_desc
    SwitchButton(
        checked = on,
        onCheckedChange = {
            on = it
            store.openWithWorkout = it
            // On: starts it. Off: brings it out of waiting, so that it stops as usual.
            if (nearbyDevicesAllowed(context)) WorkoutService.start(context)
        },
        modifier = Modifier.fillMaxWidth(),
        label = { Text(stringResource(title)) },
    )
    Text(
        stringResource(description),
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        textAlign = TextAlign.Center,
    )
}

@Composable
private fun TestModeSwitch(mode: TestMode) {
    val context = LocalContext.current
    val on by mode.enabled.collectAsStateWithLifecycle()
    SwitchButton(
        checked = on,
        onCheckedChange = mode::setEnabled,
        modifier = Modifier.fillMaxWidth(),
        label = { Text(stringResource(R.string.test_mode_title)) },
    )
    Text(
        stringResource(R.string.test_mode_desc),
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        textAlign = TextAlign.Center,
    )
    if (on) {
        Button(
            onClick = { context.startActivity(Intent(context, MainActivity::class.java)) },
            modifier = Modifier.fillMaxWidth(),
        ) { Text(stringResource(R.string.sensor_app_name)) }
    }
}
