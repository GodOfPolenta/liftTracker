// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.components

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.CloudOff
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import io.github.lifttracker.app.R
import io.github.lifttracker.core.sync.UploadError
import io.github.lifttracker.core.sync.UploadState

@Composable
fun uploadStateText(state: UploadState): String =
    when (state) {
        UploadState.NotConfigured -> stringResource(R.string.upload_state_not_configured)
        UploadState.Pending -> stringResource(R.string.upload_state_pending)
        UploadState.Uploaded -> stringResource(R.string.upload_state_uploaded)
        is UploadState.Failed -> stringResource(R.string.upload_state_error, uploadErrorText(state.error))
    }

@Composable
internal fun uploadErrorText(error: UploadError): String =
    stringResource(
        when (error) {
            UploadError.UNREACHABLE -> R.string.upload_error_unreachable
            UploadError.SERVER -> R.string.upload_error_server
            UploadError.UNAUTHORIZED -> R.string.upload_error_unauthorized
            UploadError.RECORDING_CONFLICT -> R.string.upload_error_recording_conflict
            UploadError.RECORDING_MISSING -> R.string.upload_error_recording_missing
            UploadError.RECORDING_INVALID -> R.string.upload_error_recording_invalid
            UploadError.REJECTED -> R.string.upload_error_rejected
        },
    )

/** Green when sent, amber while waiting, red on error, neutral without a server. */
@Composable
fun UploadStatusChip(
    state: UploadState,
    modifier: Modifier = Modifier,
) {
    val (tone, icon) =
        when (state) {
            UploadState.NotConfigured -> StatusTone.NEUTRAL to Icons.Filled.CloudOff
            UploadState.Pending -> StatusTone.WARNING to Icons.Filled.Schedule
            UploadState.Uploaded -> StatusTone.SUCCESS to Icons.Filled.CheckCircle
            is UploadState.Failed -> StatusTone.ERROR to Icons.Filled.ErrorOutline
        }
    StatusChip(uploadStateText(state), tone, modifier, icon)
}
