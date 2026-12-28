// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PictureRequestTest {
    @Test
    fun onlyPictures() {
        assertTrue(asksForPictures(arrayOf("image/*")))
        assertTrue(asksForPictures(arrayOf("image/jpeg", "IMAGE/PNG", "")))
    }

    @Test
    fun anyFileOtherwise() {
        assertFalse(asksForPictures(emptyArray()))
        assertFalse(asksForPictures(arrayOf("")))
        assertFalse(asksForPictures(arrayOf(".csv", "text/csv")))
        assertFalse(asksForPictures(arrayOf("image/*", "application/pdf")))
    }

    @Test
    fun captureOpensTheCamera() {
        assertEquals(FileRequest.CAMERA, request(capture = true))
        assertEquals(FileRequest.CAMERA, request(capture = true, several = true))
    }

    @Test
    fun pickerWithoutCapture() {
        assertEquals(FileRequest.PICTURE, request())
        assertEquals(FileRequest.PICTURES, request(several = true))
    }

    @Test
    fun pickerWithoutACameraApp() {
        assertEquals(FileRequest.PICTURE, request(capture = true, hasCamera = false))
        assertEquals(FileRequest.PICTURES, request(capture = true, several = true, hasCamera = false))
    }

    @Test
    fun otherInputsTakeAFile() {
        assertEquals(FileRequest.FILE, fileRequest(arrayOf(".csv"), capture = true, several = true, hasCamera = true))
        assertEquals(FileRequest.FILE, fileRequest(emptyArray(), capture = false, several = false, hasCamera = true))
    }

    private fun request(
        capture: Boolean = false,
        several: Boolean = false,
        hasCamera: Boolean = true,
    ) = fileRequest(arrayOf("image/*"), capture, several, hasCamera)
}
