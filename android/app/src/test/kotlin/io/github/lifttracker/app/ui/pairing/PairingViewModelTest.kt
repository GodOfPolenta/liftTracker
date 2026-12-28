// SPDX-License-Identifier: AGPL-3.0-or-later
package io.github.lifttracker.app.ui.pairing

import io.github.lifttracker.core.sync.ClaimResult
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class PairingViewModelTest {
    private val link = "lifttracker://pair?server=http%3A%2F%2Fnew.local&code=ABCD2345"
    private val calls = mutableListOf<String>()
    private var server: String? = null
    private var onPhonePage = false
    private var unsent = 0
    private var answer: ClaimResult = ClaimResult.Connected("lt_x", "Sam")

    private val model =
        PairingViewModel(
            PairingActions(
                currentServer = { server },
                onPhonePage = { onPhonePage },
                unsent = { unsent },
                claim = { url, code ->
                    calls += "claim $url $code"
                    answer
                },
                save = { url, token -> calls += "save $url $token" },
                ensureProfile = { calls += "profile $it" },
            ),
        )

    @Before
    fun setUp() = Dispatchers.setMain(UnconfinedTestDispatcher())

    @After
    fun tearDown() = Dispatchers.resetMain()

    @Test
    fun aLinkOnlyAsks() {
        server = "http://old.local"
        model.open(link)
        assertEquals("http://old.local", model.state.value?.replaces)
        assertEquals(emptyList<String>(), calls)
        model.cancel()
        assertNull(model.state.value)
        assertEquals(emptyList<String>(), calls)
    }

    @Test
    fun aLinkOnThePhonePageSaysSo() {
        onPhonePage = true
        model.open(link)
        assertEquals(true, model.state.value?.leavesPhonePage)
    }

    @Test
    fun theSameServerReplacesNothing() {
        server = "http://new.local"
        model.open(link)
        assertNull(model.state.value?.replaces)
    }

    @Test
    fun aLinkToAnotherServerWarnsAboutWhatIsNotSent() {
        server = "http://old.local"
        unsent = 2
        model.open(link)
        assertEquals(2, model.state.value?.unsent)
    }

    @Test
    fun aLinkToTheSameOriginDoesNotWarn() {
        server = "http://new.local:80/"
        unsent = 2
        model.open(link)
        assertEquals(0, model.state.value?.unsent)
    }

    @Test
    fun connectSavesTheServerAndTheProfile() {
        model.open(link)
        model.connect()
        assertEquals(
            listOf("claim http://new.local ABCD2345", "save http://new.local lt_x", "profile Sam"),
            calls,
        )
        assertNull(model.state.value)
        assertTrue(model.connected.value)
    }

    @Test
    fun aFailureStaysInTheDialogAndSavesNothing() {
        answer = ClaimResult.WrongCode
        model.open(link)
        model.connect()
        assertEquals(ClaimResult.WrongCode, model.state.value?.failure)
        assertEquals(listOf("claim http://new.local ABCD2345"), calls)
    }

    @Test
    fun aMalformedLinkShowsNothing() {
        model.open("lifttracker://pair?code=ABCD2345")
        assertNull(model.state.value)
    }
}
