// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.web

import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import io.github.lifttracker.app.R
import io.github.lifttracker.app.ui.components.DestroyButton
import io.github.lifttracker.app.ui.components.DialogBackButton
import io.github.lifttracker.app.ui.components.TextAction
import io.github.lifttracker.app.web.PhoneQuestion

/** The question before the phone's data go to a server, or a server is left (docs/app-host.md). */
@Composable
fun PhoneDialog(
    question: PhoneQuestion,
    onAnswer: (yes: Boolean) -> Unit,
) {
    val title: String
    val text: String
    val yes: Int
    val no: Int
    when (question) {
        is PhoneQuestion.Upload -> {
            title = stringResource(R.string.phone_upload_title, question.host)
            text =
                stringResource(R.string.phone_upload_text, question.workouts, question.routines, question.name)
            yes = R.string.phone_upload_yes
            no = R.string.phone_upload_no
        }
        is PhoneQuestion.Leave -> {
            title = stringResource(R.string.phone_leave_title, question.host)
            text = leaveText(question)
            yes = R.string.phone_leave_yes
            no = R.string.action_back
        }
    }
    AlertDialog(
        onDismissRequest = { onAnswer(false) },
        title = { Text(title) },
        text = { Text(text, modifier = Modifier.verticalScroll(rememberScrollState())) },
        confirmButton = {
            if (question is PhoneQuestion.Leave) {
                DestroyButton(stringResource(yes), onClick = { onAnswer(true) })
            } else {
                TextAction(stringResource(yes), onClick = { onAnswer(true) })
            }
        },
        dismissButton = {
            if (question is PhoneQuestion.Leave) {
                DialogBackButton(onClick = { onAnswer(false) })
            } else {
                TextAction(stringResource(no), onClick = { onAnswer(false) })
            }
        },
    )
}

@Composable
private fun leaveText(question: PhoneQuestion.Leave): String {
    val main =
        stringResource(
            if (question.complete) R.string.phone_leave_text else R.string.phone_leave_text_incomplete,
        )
    if (question.unsent <= 0) return main
    return main + "\n\n" + stringResource(R.string.phone_leave_unsent, question.unsent)
}
