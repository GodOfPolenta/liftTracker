// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import android.Manifest
import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.view.ViewGroup
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import io.github.lifttracker.app.LiftTrackerApplication
import io.github.lifttracker.app.R
import io.github.lifttracker.app.sync.SyncSnapshot
import io.github.lifttracker.app.treadmill.recordedSetJson
import io.github.lifttracker.app.watch.eventsScript
import io.github.lifttracker.core.ftms.MachineKind
import kotlinx.coroutines.flow.StateFlow

private const val TREADMILL_CHANGED =
    "window.LiftTrackerTreadmill && window.LiftTrackerTreadmill.changed && window.LiftTrackerTreadmill.changed()"

/**
 * The web view with the web app. It belongs to the activity and not to the screen, so a workout in progress
 * is not reloaded when another tab is opened. Create it with the activity: it registers result launchers.
 */
@Suppress("TooManyFunctions")
class WebAppHost(
    private val activity: ComponentActivity,
) {
    private val container get() = (activity.application as LiftTrackerApplication).container
    private val sync get() = container.sync
    private val rest by lazy { RestController(RestNotifications(activity), System::currentTimeMillis) }
    private var loaded: String? = null
    private var loadedToken: String? = null
    private var fileResult: ValueCallback<Array<Uri>>? = null
    private var askedNotifications = false

    /** What this page gave the watch link, to take back only its own. */
    private var watchEvents: ((String) -> Unit)? = null
    private var treadmillPage: (() -> Unit)? = null

    var webView: WebView? by mutableStateOf(null)
        private set
    var failed by mutableStateOf(false)
        private set
    var canGoBack by mutableStateOf(false)
        private set

    val server: StateFlow<SyncSnapshot> get() = sync.snapshot

    /** Set by the page's `treadmillOpen`, `machineOpen` or [showTreadmill] until the treadmill screen is shown. */
    var treadmillRequested by mutableStateOf(false)
        private set

    /** The kind of machine the screen was asked for; null when it was not asked for one. */
    var machineKind: MachineKind? = null
        private set

    /** The page's own tabs and its request for the app's settings. */
    val chrome = PageChrome()

    private val filePicker =
        activity.registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
            fileResult?.onReceiveValue(uri?.let { arrayOf(it) })
            fileResult = null
        }
    private val notificationPermission =
        activity.registerForActivityResult(ActivityResultContracts.RequestPermission()) {}

    /** Loads the server's page; does nothing when it is already there. */
    fun open(serverUrl: String) {
        val token = sync.config?.token
        val view = webView
        if (view != null && loaded == serverUrl) {
            // A page that is not signed in takes the new token when it loads again.
            if (loadedToken != token) view.loadUrl("$serverUrl/")
            loadedToken = token
            return
        }
        // Another server: nothing of the previous one stays.
        if (loaded != serverUrl) close()
        destroy()
        loaded = serverUrl
        loadedToken = token
        webView = create(serverUrl).also { it.loadUrl("$serverUrl/") }
    }

    fun retry() {
        val url = loaded ?: return
        failed = false
        val view = webView
        if (view == null) open(url) else view.loadUrl("$url/")
    }

    fun goBack() {
        webView?.goBack()
    }

    /** Shows the treadmill screen; a set of the workout waiting for the session stays waiting. */
    fun showTreadmill() {
        machineKind = null
        treadmillRequested = true
    }

    fun treadmillShown() {
        treadmillRequested = false
    }

    /** The treadmill screen was opened by hand: no set of the workout is waiting for it. */
    fun treadmillOpenedByHand() {
        machineKind = null
        container.treadmillHandoff.clearPending()
    }

    /** A result is waiting for `treadmillTake`; without a page it asks when it starts. */
    fun treadmillChanged() {
        val view = webView ?: return
        if (WebOrigin.same(sync.config?.url, view.url)) view.evaluateJavascript(TREADMILL_CHANGED, null)
    }

    /** The system switched between light and dark: what is under the page follows. */
    fun themeChanged() {
        webView?.setBackgroundColor(activity.getColor(R.color.window_background))
    }

    /** The server was removed: no page and no rest of it remain. */
    fun close() {
        if (loaded == null) return
        rest.stop()
        container.watch.forgetSnapshot()
        destroy()
        loaded = null
    }

    fun destroy() {
        chrome.pageGone()
        fileResult?.onReceiveValue(null)
        fileResult = null
        webView?.let {
            if (container.watch.page === watchEvents) container.watch.page = null
            watchEvents = null
            if (container.treadmillPage === treadmillPage) container.treadmillPage = null
            treadmillPage = null
            (it.parent as? ViewGroup)?.removeView(it)
            it.destroy()
        }
        webView = null
        failed = false
        canGoBack = false
    }

    /** Once, on Android 13 and later; the workout works the same if it is denied. */
    fun askNotificationPermission() {
        if (askedNotifications || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
        askedNotifications = true
        val permission = Manifest.permission.POST_NOTIFICATIONS
        if (activity.checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED) {
            notificationPermission.launch(permission)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun create(serverUrl: String): WebView {
        val view = WebView(activity)
        view.layoutParams =
            ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        // The theme's colour until the page paints, not white.
        view.setBackgroundColor(activity.getColor(R.color.window_background))
        with(view.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            // The page's own end-of-rest sound starts from a timer, not from a tap.
            mediaPlaybackRequiresUserGesture = false
        }
        view.webViewClient =
            WebAppClient(
                serverUrl = serverUrl,
                onFailed = {
                    failed = true
                    chrome.pageGone()
                },
                onHistory = { canGoBack = it },
                onRendererGone = {
                    destroy()
                    failed = true
                },
                onPageStarted = chrome::pageGone,
            )
        view.webChromeClient = chromeClient()
        val trusted = { WebOrigin.same(sync.config?.url, view.url) && webView === view }
        val deliver = { message: String -> if (trusted()) view.evaluateJavascript(eventsScript(message), null) }
        watchEvents = deliver
        container.watch.page = deliver
        val changed = { treadmillChanged() }
        treadmillPage = changed
        container.treadmillPage = changed
        view.addJavascriptInterface(
            WebAppBridge(
                trusted = trusted,
                configuredToken = { sync.config?.token.orEmpty() },
                rest = rest,
                watch = container.watch::publish,
                treadmill =
                    TreadmillBridge(
                        open = { ref, kind ->
                            container.treadmill.openForSet(ref)
                            machineKind = kind
                            treadmillRequested = true
                        },
                        take = { container.treadmillHandoff.take() },
                        recording = { recordedSetJson(container.treadmill.recordedSet()) },
                        done = { container.treadmill.setDone(it) },
                        undone = { container.treadmill.setUndone(it) },
                    ),
                frame = FrameBridge(chrome::ownTabs, chrome::settingsOpen, container.units::choose),
            ),
            "LiftTrackerHost",
        )
        return view
    }

    /** The default client also shows the page's `alert` and `confirm` dialogs. */
    private fun chromeClient() =
        object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView,
                filePathCallback: ValueCallback<Array<Uri>>,
                fileChooserParams: FileChooserParams,
            ): Boolean {
                fileResult?.onReceiveValue(null)
                fileResult = filePathCallback
                try {
                    // CSV files are labelled with many different types, so none is filtered out.
                    filePicker.launch(arrayOf("*/*"))
                } catch (_: ActivityNotFoundException) {
                    fileResult = null
                    return false
                }
                return true
            }
        }
}
