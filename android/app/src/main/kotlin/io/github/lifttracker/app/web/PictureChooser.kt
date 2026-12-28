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

/** The system chooser with the phone's pictures and the camera, for a page that asks for pictures. */
class PictureChooser(
    private val context: Context,
) {
    private val folder by lazy { File(context.cacheDir, "camera") }
    private var shot: File? = null

    /** Removes the pictures taken before: no page holds them any more. */
    fun deleteLeftovers() {
        folder.listFiles()?.forEach { it.delete() }
    }

    fun intent(several: Boolean): Intent {
        val pictures =
            Intent(Intent.ACTION_GET_CONTENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType("image/*")
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, several)
        val chooser = Intent.createChooser(pictures, null)
        camera()?.let { chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(it)) }
        return chooser
    }

    /** What was taken or picked; null when the chooser was left without a picture. */
    fun result(
        resultCode: Int,
        data: Intent?,
    ): Array<Uri>? {
        val taken = shot
        shot = null
        // The camera writes to the file and may return nothing: a filled file is the answer.
        val fromCamera = taken != null && taken.length() > 0
        if (!fromCamera) taken?.delete()
        return when {
            resultCode != Activity.RESULT_OK -> null
            taken != null && fromCamera -> arrayOf(uriFor(taken))
            else -> picked(data)
        }
    }

    private fun picked(data: Intent?): Array<Uri>? {
        val clip = data?.clipData
        val uris =
            if (clip != null) {
                List(clip.itemCount) { clip.getItemAt(it).uri }.filterNotNull()
            } else {
                listOfNotNull(data?.data)
            }
        return uris.takeIf { it.isNotEmpty() }?.toTypedArray()
    }

    /** Null without a camera app. */
    private fun camera(): Intent? {
        val capture = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
        if (capture.resolveActivity(context.packageManager) == null) return null
        folder.mkdirs()
        val file = File.createTempFile("picture-", ".jpg", folder)
        shot = file
        val uri = uriFor(file)
        capture.putExtra(MediaStore.EXTRA_OUTPUT, uri)
        capture.clipData = ClipData.newRawUri(null, uri)
        capture.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
        return capture
    }

    private fun uriFor(file: File) = FileProvider.getUriForFile(context, "${context.packageName}.files", file)
}
