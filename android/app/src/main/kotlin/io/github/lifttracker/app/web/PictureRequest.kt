// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

/** True when the page's file input takes pictures and nothing else; no type at all means any file. */
fun asksForPictures(acceptTypes: Array<String>): Boolean {
    val types = acceptTypes.map { it.trim() }.filter { it.isNotEmpty() }
    return types.isNotEmpty() && types.all { it.startsWith("image/", ignoreCase = true) }
}

/** What a file input of the page opens. */
enum class FileRequest { CAMERA, PICTURE, PICTURES, FILE }

/** [capture] and [several] are the input's `capture` and `multiple`; without a camera app the picker opens. */
fun fileRequest(
    acceptTypes: Array<String>,
    capture: Boolean,
    several: Boolean,
    hasCamera: Boolean,
): FileRequest =
    when {
        !asksForPictures(acceptTypes) -> FileRequest.FILE
        capture && hasCamera -> FileRequest.CAMERA
        several -> FileRequest.PICTURES
        else -> FileRequest.PICTURE
    }
