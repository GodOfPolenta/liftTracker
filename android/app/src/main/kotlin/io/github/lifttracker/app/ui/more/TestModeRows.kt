// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.more

import android.content.Context
import android.content.Intent
import android.widget.Toast
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.github.lifttracker.app.LiftTrackerApplication
import io.github.lifttracker.app.R
import io.github.lifttracker.app.treadmill.TreadmillPhase
import io.github.lifttracker.app.ui.components.AppSwitch
import io.github.lifttracker.app.ui.components.DestroyButton
import io.github.lifttracker.app.ui.components.DialogBackButton
import io.github.lifttracker.app.ui.components.PageMargin
import io.github.lifttracker.app.ui.components.SecondaryButton
import io.github.lifttracker.app.ui.components.SettingsRow
import io.github.lifttracker.core.testlog.TestMode
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/** Whether the test mode is on: the pages used for testing are offered only then. */
@Composable
fun testModeEnabled(): Boolean {
    val context = LocalContext.current
    val mode = remember { (context.applicationContext as LiftTrackerApplication).container.testMode }
    val enabled by mode.enabled.collectAsStateWithLifecycle()
    return enabled
}

/**
 * The test mode switch, the pages used for testing while it is on and, once there are files, what can
 * be done with them.
 */
@Composable
fun TestModeRows(
    onOpenSensors: () -> Unit,
    onOpenProbe: () -> Unit,
) {
    val context = LocalContext.current
    val container = remember { (context.applicationContext as LiftTrackerApplication).container }
    val mode = container.testMode
    val enabled by mode.enabled.collectAsStateWithLifecycle()
    val treadmill by container.treadmill.state.collectAsStateWithLifecycle()
    var changes by remember { mutableIntStateOf(0) }
    val hasFiles by produceState(false, enabled, changes) {
        value =
            withContext(Dispatchers.IO) {
                mode.log?.flush()
                mode.files().isNotEmpty()
            }
    }
    var confirmDelete by rememberSaveable { mutableStateOf(false) }
    val scope = rememberCoroutineScope()

    SettingsRow(
        title = stringResource(R.string.test_mode_title),
        description = stringResource(R.string.test_mode_desc),
        onClick = { mode.setEnabled(!enabled) },
        trailing = { AppSwitch(checked = enabled, onCheckedChange = mode::setEnabled) },
    )
    if (enabled) {
        SettingsRow(
            stringResource(R.string.more_sensors),
            stringResource(R.string.more_sensors_desc),
            onClick = onOpenSensors,
        )
        // The test page makes its own connection: not offered while a machine is connected or recording.
        if (treadmill.phase == TreadmillPhase.IDLE) {
            SettingsRow(
                stringResource(R.string.treadmill_open_probe),
                stringResource(R.string.treadmill_open_probe_desc),
                onClick = onOpenProbe,
            )
        }
    }
    if (hasFiles) {
        SettingsRow(
            stringResource(R.string.test_mode_share),
            stringResource(R.string.test_mode_share_desc),
            onClick = { scope.launch { share(context, mode) } },
        )
        SecondaryButton(
            stringResource(R.string.test_mode_delete),
            onClick = { confirmDelete = true },
            modifier = Modifier.fillMaxWidth().padding(horizontal = PageMargin, vertical = 10.dp),
            danger = true,
        )
    }
    if (confirmDelete) {
        AlertDialog(
            onDismissRequest = { confirmDelete = false },
            title = { Text(stringResource(R.string.test_mode_delete)) },
            text = { Text(stringResource(R.string.test_mode_delete_confirm)) },
            confirmButton = {
                DestroyButton(
                    stringResource(R.string.action_delete),
                    onClick = {
                        confirmDelete = false
                        scope.launch {
                            withContext(Dispatchers.IO) { mode.delete() }
                            changes++
                        }
                    },
                )
            },
            dismissButton = { DialogBackButton(onClick = { confirmDelete = false }) },
        )
    }
}

private suspend fun share(
    context: Context,
    mode: TestMode,
) {
    val zip = withContext(Dispatchers.IO) { zip(context, mode) }
    if (zip == null) {
        Toast.makeText(context, R.string.test_mode_share_failed, Toast.LENGTH_LONG).show()
        return
    }
    val uri = FileProvider.getUriForFile(context, "${context.packageName}.files", zip)
    val intent =
        Intent(Intent.ACTION_SEND).apply {
            type = "application/zip"
            putExtra(Intent.EXTRA_STREAM, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
    context.startActivity(Intent.createChooser(intent, null))
}

/** All the files in one ZIP among the exports, or null when it cannot be written. */
private fun zip(
    context: Context,
    mode: TestMode,
): File? {
    mode.log?.flush()
    return try {
        val folder = File(context.cacheDir, "exports").apply { mkdirs() }
        val target = File(folder, "lifttracker-test.zip")
        ZipOutputStream(target.outputStream().buffered()).use { out -> mode.files().forEach { out.add(it) } }
        target
    } catch (_: IOException) {
        null
    }
}

private fun ZipOutputStream.add(file: File) {
    putNextEntry(ZipEntry(file.name))
    file.inputStream().use { it.copyTo(this) }
    closeEntry()
}
