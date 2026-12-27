// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.wear

import android.os.SystemClock
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.EdgeButton
import androidx.wear.compose.material3.EdgeButtonSize
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.Text
import kotlinx.coroutines.delay

private const val QUESTION_TOP = 0.15f
private const val STOP_WIDTH = 0.52f
private val STOP_HEIGHT = 48.dp

/** An open question, asked at [askedAtElapsedMs]. */
data class StopQuestion(
    val askedAtElapsedMs: Long,
)

/**
 * "Stop the recording?" in the place of the set: "Stop" in the middle, "Go on" where the check mark was.
 * Without an answer it goes on.
 */
@Composable
fun BoxScope.StopQuestionContent(
    question: StopQuestion,
    side: Dp,
    onStop: () -> Unit,
    onGoOn: () -> Unit,
) {
    val goOn by rememberUpdatedState(onGoOn)
    LaunchedEffect(question) {
        delay(STOP_QUESTION_MS)
        goOn()
    }
    // With the screen off the delay above may not run on.
    LifecycleEventEffect(Lifecycle.Event.ON_STOP) { goOn() }

    LimitedTextSize {
        Text(
            stringResource(R.string.workout_stop_recording),
            modifier = Modifier.align(Alignment.TopCenter).padding(top = side * QUESTION_TOP).width(side * TEXT_WIDTH),
            style = MaterialTheme.typography.titleSmall,
            textAlign = TextAlign.Center,
            maxLines = 2,
        )
        Button(
            onClick = {
                if (stopTakesTap(SystemClock.elapsedRealtime() - question.askedAtElapsedMs)) onStop()
            },
            colors =
                ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.error,
                    contentColor = MaterialTheme.colorScheme.onError,
                ),
            modifier =
                Modifier
                    .align(Alignment.Center)
                    .width(side * STOP_WIDTH)
                    .defaultMinSize(minHeight = STOP_HEIGHT),
        ) {
            Text(
                stringResource(R.string.workout_stop),
                modifier = Modifier.fillMaxWidth(),
                textAlign = TextAlign.Center,
                maxLines = 1,
            )
        }
        EdgeButton(
            onClick = onGoOn,
            buttonSize = EdgeButtonSize.Small,
            colors =
                ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.surfaceContainer,
                    contentColor = MaterialTheme.colorScheme.onSurface,
                ),
            modifier = Modifier.align(Alignment.BottomCenter),
        ) {
            Text(stringResource(R.string.workout_go_on), maxLines = 1)
        }
    }
}
