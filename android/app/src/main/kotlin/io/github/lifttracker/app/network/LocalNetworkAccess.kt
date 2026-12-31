// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.network

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import io.github.lifttracker.core.sync.LocalNetwork
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.net.InetAddress

/** Android 17, the first one that keeps apps off the local network. */
private const val FIRST_API_THAT_ASKS = 37

/**
 * The permission to reach a server on the home network. Nothing is refused without it: over a VPN or the
 * mobile network the server answers anyway. Create it with the activity: it registers a result launcher.
 */
class LocalNetworkAccess(
    private val activity: ComponentActivity,
) {
    private val mutex = Mutex()
    private var pending: CompletableDeferred<Boolean>? = null
    private val launcher =
        activity.registerForActivityResult(ActivityResultContracts.RequestPermission()) { pending?.complete(it) }

    init {
        activity.lifecycle.addObserver(
            object : DefaultLifecycleObserver {
                override fun onDestroy(owner: LifecycleOwner) {
                    pending?.complete(false)
                }
            },
        )
    }

    /** True when [url] is on the local network and the app may not reach it. */
    suspend fun blocks(url: String): Boolean =
        Build.VERSION.SDK_INT >= FIRST_API_THAT_ASKS &&
            activity.checkSelfPermission(Manifest.permission.ACCESS_LOCAL_NETWORK) !=
            PackageManager.PERMISSION_GRANTED &&
            withContext(Dispatchers.IO) {
                LocalNetwork.needsAccess(url) { InetAddress.getAllByName(it).toList() }
            }

    /**
     * Asks for the permission when [url] needs it; true only if this call got it. With [onlyOnce] the question
     * is put once per process.
     */
    suspend fun ask(
        url: String,
        onlyOnce: Boolean = false,
    ): Boolean =
        // One question at a time: Android cancels a second one.
        mutex.withLock {
            if (!blocks(url)) return@withLock false
            val answer = pending?.takeIf { it.isActive } ?: request(onlyOnce)
            answer?.await() == true
        }

    private fun request(onlyOnce: Boolean): CompletableDeferred<Boolean>? {
        if (activity.isDestroyed || (onlyOnce && askedOnce)) return null
        if (onlyOnce) askedOnce = true
        return CompletableDeferred<Boolean>().also {
            pending = it
            launcher.launch(Manifest.permission.ACCESS_LOCAL_NETWORK)
        }
    }

    private companion object {
        var askedOnce = false
    }
}
