// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import android.content.res.AssetManager
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import java.io.ByteArrayInputStream
import java.io.IOException
import java.io.InputStream

private val HEADERS = mapOf("Cache-Control" to "no-cache")

/** Answers the requests to the phone page's origin from the assets; null lets a request go to the network. */
class PhonePageFiles(
    private val assets: AssetManager,
) {
    fun respond(request: WebResourceRequest): WebResourceResponse? =
        when (val wanted = pageRequest(request.method, request.url.toString())) {
            PageRequest.Elsewhere -> null
            PageRequest.Missing -> missing()
            is PageRequest.File -> file(wanted)
        }

    private fun file(wanted: PageRequest.File): WebResourceResponse {
        val content =
            try {
                assets.open(wanted.asset)
            } catch (_: IOException) {
                return missing()
            }
        if (!wanted.headOnly) return response(wanted.mimeType, OK, "OK", content)
        content.close()
        return response(wanted.mimeType, OK, "OK", empty())
    }

    private fun missing() = response("text/plain", NOT_FOUND, "Not Found", empty())

    private fun empty() = ByteArrayInputStream(ByteArray(0))

    private fun response(
        mimeType: String,
        status: Int,
        reason: String,
        content: InputStream,
    ) = WebResourceResponse(mimeType, "utf-8", status, reason, HEADERS, content)

    private companion object {
        const val OK = 200
        const val NOT_FOUND = 404
    }
}
