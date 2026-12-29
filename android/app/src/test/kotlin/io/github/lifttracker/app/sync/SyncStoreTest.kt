// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.sync

import android.content.SharedPreferences
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** Preferences in memory: what the store reads and writes. */
@Suppress("TooManyFunctions")
internal class MemoryPreferences : SharedPreferences {
    private val values = mutableMapOf<String, Any?>()

    override fun getAll(): Map<String, *> = values

    override fun getString(
        key: String,
        defValue: String?,
    ) = values[key] as String? ?: defValue

    override fun getBoolean(
        key: String,
        defValue: Boolean,
    ) = values[key] as Boolean? ?: defValue

    override fun contains(key: String) = key in values

    override fun edit(): SharedPreferences.Editor =
        object : SharedPreferences.Editor {
            override fun putString(
                key: String,
                value: String?,
            ) = apply { values[key] = value }

            override fun putBoolean(
                key: String,
                value: Boolean,
            ) = apply { values[key] = value }

            override fun remove(key: String) = apply { values.remove(key) }

            override fun apply() = Unit

            override fun commit() = true

            override fun clear() = apply { values.clear() }

            override fun putStringSet(
                key: String,
                values: MutableSet<String>?,
            ) = error("unused")

            override fun putInt(
                key: String,
                value: Int,
            ) = apply { values[key] = value }

            override fun putLong(
                key: String,
                value: Long,
            ) = error("unused")

            override fun putFloat(
                key: String,
                value: Float,
            ) = error("unused")
        }

    override fun getStringSet(
        key: String,
        defValues: MutableSet<String>?,
    ) = error("unused")

    override fun getInt(
        key: String,
        defValue: Int,
    ) = values[key] as Int? ?: defValue

    override fun getLong(
        key: String,
        defValue: Long,
    ) = error("unused")

    override fun getFloat(
        key: String,
        defValue: Float,
    ) = error("unused")

    override fun registerOnSharedPreferenceChangeListener(
        listener: SharedPreferences.OnSharedPreferenceChangeListener,
    ) = Unit

    override fun unregisterOnSharedPreferenceChangeListener(
        listener: SharedPreferences.OnSharedPreferenceChangeListener,
    ) = Unit
}

class SyncStoreTest {
    private val prefs = MemoryPreferences()

    @Test
    fun withNothingChosenThereIsNoPage() {
        assertNull(
            SyncStore(prefs)
                .snapshot.value.pageUrl,
        )
    }

    @Test
    fun theChoiceIsKept() {
        SyncStore(prefs).choosePhoneOnly()
        val snapshot = SyncStore(prefs).snapshot.value
        assertEquals(PHONE_PAGE_URL, snapshot.pageUrl)
        assertEquals(true, snapshot.showsPhonePage)
        // Uploads stay off: there is no server.
        assertNull(snapshot.config)
    }

    @Test
    fun aServerWinsAndRemovingItGoesBackToThePhone() {
        val store = SyncStore(prefs)
        store.choosePhoneOnly()
        store.saveConfig("http://server.local", "lt_x")
        assertEquals("http://server.local", store.snapshot.value.pageUrl)
        assertEquals(false, store.snapshot.value.showsPhonePage)
        store.clearConfig()
        assertEquals(PHONE_PAGE_URL, store.snapshot.value.pageUrl)
    }

    @Test
    fun removingAServerWithoutTheChoiceLeavesNoPage() {
        val store = SyncStore(prefs)
        store.saveConfig("http://server.local", "lt_x")
        store.clearConfig()
        assertNull(store.snapshot.value.pageUrl)
    }

    @Test
    fun anAppWithoutThePageCannotShowIt() {
        SyncStore(prefs).choosePhoneOnly()
        val store = SyncStore(prefs, hasPage = false)
        assertNull(store.snapshot.value.pageUrl)
        store.choosePhoneOnly()
        assertNull(store.snapshot.value.pageUrl)
    }

    @Test
    fun theUnsentCountIsKept() {
        val store = SyncStore(prefs)
        store.saveConfig("https://server.local", "lt_x")
        store.keepUnsent(3)
        assertEquals(3, SyncStore(prefs).snapshot.value.unsent)
        store.keepUnsent(-1)
        assertEquals(0, store.snapshot.value.unsent)
    }

    @Test
    fun theCountStaysWithTheSameOriginOnly() {
        val store = SyncStore(prefs)
        store.saveConfig("https://server.local", "lt_x")
        store.keepUnsent(3)
        store.saveConfig("https://SERVER.local:443/", "lt_y")
        assertEquals(3, store.snapshot.value.unsent)
        store.saveConfig("http://server.local", "lt_y")
        assertEquals(0, store.snapshot.value.unsent)
        assertEquals(0, SyncStore(prefs).snapshot.value.unsent)
    }

    @Test
    fun removingTheServerForgetsTheCount() {
        val store = SyncStore(prefs)
        store.saveConfig("https://server.local", "lt_x")
        store.keepUnsent(3)
        store.clearConfig()
        assertEquals(0, store.snapshot.value.unsent)
        assertEquals(0, SyncStore(prefs).snapshot.value.unsent)
    }

    @Test
    fun thePhonePageHasNoCount() {
        val store = SyncStore(prefs)
        store.choosePhoneOnly()
        store.keepUnsent(3)
        assertEquals(0, store.snapshot.value.unsent)
    }

    @Test
    fun onlyAMoveWithSomethingToSendIsAsked() {
        val saved = "https://server.local"
        assertEquals(true, asksBeforeMoving(saved, "https://other.local", 1))
        assertEquals(true, asksBeforeMoving(saved, "http://server.local", 1))
        assertEquals(true, asksBeforeMoving(saved, "https://server.local:8443", 1))
        assertEquals(false, asksBeforeMoving(saved, "https://server.local/app", 1))
        assertEquals(false, asksBeforeMoving(saved, "https://other.local", 0))
        assertEquals(false, asksBeforeMoving(null, "https://other.local", 1))
    }
}
