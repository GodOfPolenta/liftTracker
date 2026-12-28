// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import android.app.Activity
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.MediaStore
import androidx.core.content.FileProvider
import java.io.File

/** The phone's camera app, taking one picture into a private file for a page that asks for it. */
class PictureCamera(
    private val context: Context,
) {
    private val folder by lazy { File(context.cacheDir, "camera") }
    private var shot: File? = null

    /** False without a camera app. */
    fun available(): Boolean = Intent(MediaStore.ACTION_IMAGE_CAPTURE).resolveActivity(context.packageManager) != null

    /** Removes the pictures taken before: no page holds them any more. */
    fun deleteLeftovers() {
        folder.listFiles()?.forEach { it.delete() }
    }

    /** Opens the camera app on a new file. */
    fun intent(): Intent {
        folder.mkdirs()
        val file = File.createTempFile("picture-", ".jpg", folder)
        shot = file
        val uri = uriFor(file)
        return Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
            putExtra(MediaStore.EXTRA_OUTPUT, uri)
            clipData = ClipData.newRawUri(null, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
        }
    }

    /** The picture taken; null when the camera was left without one. */
    fun result(resultCode: Int): Array<Uri>? {
        val taken = shot ?: return null
        shot = null
        // The camera writes to the file and may return nothing: a filled file is the answer.
        if (taken.length() == 0L) {
            taken.delete()
            return null
        }
        return if (resultCode == Activity.RESULT_OK) arrayOf(uriFor(taken)) else null
    }

    private fun uriFor(file: File) = FileProvider.getUriForFile(context, "${context.packageName}.files", file)
}
