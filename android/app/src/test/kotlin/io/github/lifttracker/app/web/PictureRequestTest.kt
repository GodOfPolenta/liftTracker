// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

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
}
