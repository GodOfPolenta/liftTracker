// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.http.SslError
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient

private const val SERVER_ERROR_MIN = 500
private val EXTERNAL_SCHEMES = setOf("http", "https", "mailto", "tel")

/** Keeps the web view on the pages of one origin and reports when its page cannot be shown. */
class WebAppClient(
    private val serverUrl: String,
    /** Set when the page is the one inside the app. */
    private val phonePage: PhonePageFiles?,
    private val onFailed: () -> Unit,
    private val onHistory: (canGoBack: Boolean) -> Unit,
    private val onRendererGone: () -> Unit,
    private val onPageStarted: () -> Unit,
) : WebViewClient() {
    override fun onPageStarted(
        view: WebView,
        url: String?,
        favicon: Bitmap?,
    ) = onPageStarted()

    override fun shouldInterceptRequest(
        view: WebView,
        request: WebResourceRequest,
    ): WebResourceResponse? = phonePage?.respond(request)

    override fun shouldOverrideUrlLoading(
        view: WebView,
        request: WebResourceRequest,
    ): Boolean {
        if (WebOrigin.same(serverUrl, request.url.toString())) return false
        if (request.isForMainFrame && request.url.scheme?.lowercase() in EXTERNAL_SCHEMES) {
            openOutside(view.context, Intent(Intent.ACTION_VIEW, request.url))
        }
        return true
    }

    override fun doUpdateVisitedHistory(
        view: WebView,
        url: String?,
        isReload: Boolean,
    ) = onHistory(view.canGoBack())

    override fun onReceivedError(
        view: WebView,
        request: WebResourceRequest,
        error: WebResourceError,
    ) {
        if (request.isForMainFrame) onFailed()
    }

    override fun onReceivedHttpError(
        view: WebView,
        request: WebResourceRequest,
        errorResponse: WebResourceResponse,
    ) {
        if (request.isForMainFrame && errorResponse.statusCode >= SERVER_ERROR_MIN) onFailed()
    }

    /** A bad certificate is never accepted. */
    override fun onReceivedSslError(
        view: WebView,
        handler: SslErrorHandler,
        error: SslError,
    ) {
        handler.cancel()
        if (WebOrigin.same(serverUrl, error.url)) onFailed()
    }

    override fun onRenderProcessGone(
        view: WebView,
        detail: RenderProcessGoneDetail,
    ): Boolean {
        onRendererGone()
        return true
    }

    private fun openOutside(
        context: Context,
        intent: Intent,
    ) {
        try {
            context.startActivity(intent.addCategory(Intent.CATEGORY_BROWSABLE))
        } catch (_: ActivityNotFoundException) {
            // No app can open it: the link does nothing.
        }
    }
}
