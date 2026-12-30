// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.web

import android.Manifest
import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.view.ViewGroup
import android.webkit.ServiceWorkerClient
import android.webkit.ServiceWorkerController
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import androidx.activity.ComponentActivity
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.lifecycleScope
import io.github.lifttracker.app.LiftTrackerApplication
import io.github.lifttracker.app.R
import io.github.lifttracker.app.sync.PHONE_PAGE_URL
import io.github.lifttracker.app.sync.SyncSnapshot
import io.github.lifttracker.app.treadmill.recordedSetJson
import io.github.lifttracker.app.watch.eventsScript
import io.github.lifttracker.core.ftms.MachineKind
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

private const val TREADMILL_CHANGED =
    "window.LiftTrackerTreadmill && window.LiftTrackerTreadmill.changed && window.LiftTrackerTreadmill.changed()"

/** The page's own limit of pictures in one message; where the picker lets more through, the page cuts. */
private const val PICTURES_AT_ONCE = 4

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

    /** The web app is on screen in [webView], so it can be moved to a link. */
    private var pageReady = false
    private val waitingLink = WaitingLink()
    private var fileResult: ValueCallback<Array<Uri>>? = null
    private var askedNotifications = false
    private val fileSaver = PageFileSaver(activity)
    private val listener = PageListener(activity)

    /** False for an app built without the page inside. */
    val hasPage: Boolean get() = sync.hasPage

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

    /** Set when a server was left, until the phone's page is shown. */
    var phonePageRequested by mutableStateOf(false)
        private set

    /** Moving between the phone and a server (docs/app-host.md), with its dialog. */
    val phone by lazy {
        val main = Handler(Looper.getMainLooper())
        PhoneMove(
            sync = sync,
            copy = container.pageCopy,
            hand = container.pageHand,
            toMain = { main.post(it) },
            onLeft = { phonePageRequested = true },
        )
    }

    private val filePicker =
        activity.registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
            answerFile(uri?.let { arrayOf(it) })
        }
    private val picturePicker =
        activity.registerForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
            answerFile(uri?.let { arrayOf(it) })
        }
    private val picturesPicker =
        activity.registerForActivityResult(
            ActivityResultContracts.PickMultipleVisualMedia(PICTURES_AT_ONCE),
        ) { uris ->
            answerFile(uris.takeIf { it.isNotEmpty() }?.toTypedArray())
        }
    private val camera = PictureCamera(activity)
    private val cameraApp =
        activity.registerForActivityResult(ActivityResultContracts.StartActivityForResult()) {
            answerFile(camera.result(it.resultCode))
        }
    private val notificationPermission =
        activity.registerForActivityResult(ActivityResultContracts.RequestPermission()) {}

    init {
        // The activity has no cache folder yet while its fields are built.
        activity.lifecycle.addObserver(
            object : DefaultLifecycleObserver {
                override fun onCreate(owner: LifecycleOwner) {
                    camera.deleteLeftovers()
                    owner.lifecycleScope.launch { followServer() }
                }
            },
        )
    }

    /**
     * A server saved, by the server screen or a pairing link, ends what the page before had asked. The phone's
     * page is told first that it is about to be replaced, without waiting for it.
     */
    private suspend fun followServer() {
        sync.snapshot
            .map { it.config }
            .distinctUntilChanged()
            .drop(1)
            .collect { config ->
                phone.pageGone()
                val view = webView
                if (config != null && loaded == PHONE_PAGE_URL) view?.evaluateJavascript(LEAVING_SCRIPT, null)
            }
    }

    fun phonePageShown() {
        phonePageRequested = false
    }

    /** Loads the page at [pageUrl], the server's or the phone's; does nothing when it is already there. */
    fun open(pageUrl: String) {
        val token = sync.config?.token
        val view = webView
        if (view != null && loaded == pageUrl) {
            // A page that is not signed in takes the new token when it loads again.
            if (loadedToken != token) {
                pageReady = false
                view.loadUrl("$pageUrl/")
            }
            loadedToken = token
            return
        }
        // Another page: nothing of the previous one stays.
        if (loaded != pageUrl) close()
        destroy()
        loaded = pageUrl
        loadedToken = token
        webView = create(pageUrl).also { it.loadUrl("$pageUrl/") }
    }

    fun retry() {
        val url = loaded ?: return
        failed = false
        pageReady = false
        val view = webView
        if (view == null) open(url) else view.loadUrl("$url/")
    }

    fun goBack() {
        webView?.goBack()
    }

    /** Moves the page to [path], now or as soon as it is there. */
    fun openLink(path: String) {
        waitingLink.keep(path)
        deliverLink()
    }

    private fun deliverLink() {
        val view = webView ?: return
        val url = pageUrl()
        // Not into a page that is about to be replaced or loaded again.
        val current = loaded == url && loadedToken == sync.config?.token
        waitingLink.deliver(pageReady && current && WebOrigin.same(url, view.url)) {
            view.evaluateJavascript(it, null)
        }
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
        if (WebOrigin.same(pageUrl(), view.url)) view.evaluateJavascript(TREADMILL_CHANGED, null)
    }

    /** The system switched between light and dark: what is under the page follows. */
    fun themeChanged() {
        webView?.setBackgroundColor(activity.getColor(R.color.window_background))
    }

    private fun pageUrl() = sync.snapshot.value.pageUrl

    /** The page is not wanted any more: neither it nor its rest remain. */
    fun close() {
        if (loaded == null) return
        rest.stop()
        container.watch.forgetSnapshot()
        destroy()
        loaded = null
    }

    fun destroy() {
        chrome.pageGone()
        phone.pageGone()
        answerFile(null)
        webView?.let {
            if (container.watch.page === watchEvents) container.watch.page = null
            watchEvents = null
            if (container.treadmillPage === treadmillPage) container.treadmillPage = null
            treadmillPage = null
            (it.parent as? ViewGroup)?.removeView(it)
            it.destroy()
        }
        webView = null
        pageReady = false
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
    private fun create(pageUrl: String): WebView {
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
        // The app makes the view end above the keyboard (AppNavigation): a WebView of version 139 or later
        // would make room for it a second time.
        ViewCompat.setOnApplyWindowInsetsListener(view) { target, insets ->
            val rest = WindowInsetsCompat.Builder(insets).setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE).build()
            ViewCompat.onApplyWindowInsets(target, rest)
        }
        view.webViewClient = pageClient(pageUrl)
        view.webChromeClient = chromeClient()
        val trusted = { WebOrigin.same(pageUrl(), view.url) && webView === view }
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
                routines = container.watch::publishRoutines,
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
                frame = frameBridge(),
                save = { name, json -> fileSaver.save(name, json) { saved(view, trusted, it) } },
                copy = copyBridge(view, trusted),
                speech = { language ->
                    listener.listen(language) { result, text -> heard(view, trusted, result, text) }
                },
                hasCamera = camera::available,
                share = { shareText(activity, it) },
            ),
            "LiftTrackerHost",
        )
        return view
    }

    private fun copyBridge(
        view: WebView,
        trusted: () -> Boolean,
    ) = CopyBridge(
        inApp = { sync.snapshot.value.showsPhonePage },
        move = phone,
        tell = { if (trusted()) view.evaluateJavascript(it, null) },
    )

    private fun frameBridge() =
        FrameBridge(
            ownTabs = chrome::ownTabs,
            settingsOpen = chrome::settingsOpen,
            settingsShow = chrome::settingsShow,
            serverOpen = chrome::serverOpen,
            units = container.units::choose,
            restBeep = container.restBeep::choose,
            unsent = sync::keepUnsent,
        )

    private fun pageClient(pageUrl: String): WebAppClient {
        // Nothing is intercepted on a server's page.
        val phonePage = if (sync.snapshot.value.showsPhonePage) PhonePageFiles(activity.assets) else null
        if (phonePage != null) answerServiceWorker(phonePage)
        return WebAppClient(
            serverUrl = pageUrl,
            phonePage = phonePage,
            onFailed = {
                failed = true
                pageReady = false
                chrome.pageGone()
            },
            onLoaded = {
                failed = false
                pageReady = true
                deliverLink()
            },
            onHistory = { canGoBack = it },
            onRendererGone = {
                destroy()
                failed = true
            },
            onPageStarted = {
                pageReady = false
                chrome.pageGone()
                phone.pageGone()
            },
        )
    }

    private fun saved(
        view: WebView,
        trusted: () -> Boolean,
        result: SaveResult,
    ): Boolean {
        if (!trusted()) return false
        view.evaluateJavascript(savedScript(result), null)
        return true
    }

    /** Only the page that asked, and only while it is still the server's. */
    private fun heard(
        view: WebView,
        trusted: () -> Boolean,
        result: HeardResult,
        text: String,
    ) {
        if (trusted()) view.evaluateJavascript(heardScript(result, text), null)
    }

    /** A service worker's requests do not reach the web view's client: none may leave the phone either. */
    private fun answerServiceWorker(files: PhonePageFiles) {
        ServiceWorkerController.getInstance().setServiceWorkerClient(
            object : ServiceWorkerClient() {
                override fun shouldInterceptRequest(request: WebResourceRequest) = files.respond(request)
            },
        )
    }

    /** The page's file input stays blocked until it gets an answer: null when nothing was chosen. */
    private fun answerFile(uris: Array<Uri>?) {
        fileResult?.onReceiveValue(uris)
        fileResult = null
    }

    private fun openFileInput(params: WebChromeClient.FileChooserParams) {
        val request =
            fileRequest(
                acceptTypes = params.acceptTypes,
                capture = params.isCaptureEnabled,
                several = params.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE,
                hasCamera = camera.available(),
            )
        val pictureOnly = PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
        try {
            when (request) {
                FileRequest.CAMERA -> cameraApp.launch(camera.intent())
                FileRequest.PICTURE -> picturePicker.launch(pictureOnly)
                FileRequest.PICTURES -> picturesPicker.launch(pictureOnly)
                // CSV files are labelled with many different types, so none is filtered out.
                FileRequest.FILE -> filePicker.launch(arrayOf("*/*"))
            }
        } catch (_: ActivityNotFoundException) {
            answerFile(null)
        }
    }

    /** The default client also shows the page's `alert` and `confirm` dialogs. */
    private fun chromeClient() =
        object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView,
                filePathCallback: ValueCallback<Array<Uri>>,
                fileChooserParams: FileChooserParams,
            ): Boolean {
                answerFile(null)
                fileResult = filePathCallback
                openFileInput(fileChooserParams)
                return true
            }
        }
}
