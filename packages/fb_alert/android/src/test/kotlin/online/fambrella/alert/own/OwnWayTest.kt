package online.fambrella.alert.own

import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import online.fambrella.alert.own.OwnWay.State
import online.fambrella.core.OwnSos
import online.fambrella.core.SosKind
import online.fambrella.core.SosStage

@OptIn(ExperimentalCoroutinesApi::class)
class OwnWayTest {
    private val sos = MutableStateFlow<OwnSos?>(null)
    private val appVisible = MutableStateFlow(false)
    private val page = Any()

    private fun story(tell: TestScope.(OwnWay) -> Unit) = runTest { tell(OwnWay(backgroundScope, sos, appVisible)) }

    private fun running(kind: SosKind) = OwnSos("s", kind, Instant.EPOCH, SosStage.Sending, emptyList())

    @Test fun `from the page to hold until the SOS is over`() = story { way ->
        val seen = mutableListOf<State>()
        backgroundScope.launch { way.states.collect { seen += it } }
        runCurrent()
        way.enter(page)
        // At once, because the app counts as visible in the next moment.
        assertEquals(State.InFront, way.now)
        runCurrent()
        sos.value = running(SosKind.Sos)
        way.leave(page)
        assertEquals(State.Taken, way.now)
        runCurrent()
        sos.value = null
        runCurrent()
        assertEquals(listOf(State.Free, State.InFront, State.Taken, State.Free), seen)
    }

    @Test fun `the page of the app counts only while it can be seen`() = story { way ->
        way.showsInApp(true)
        assertEquals(State.Free, way.now)
        appVisible.value = true
        assertEquals(State.InFront, way.now)
        appVisible.value = false
        assertEquals(State.Free, way.now)
        appVisible.value = true
        way.showsInApp(false)
        assertEquals(State.Free, way.now)
    }

    @Test fun `no card opens above the dialler that the person has gone to from there`() = story { way ->
        way.enter(page)
        way.leave(page, toCall = true)
        assertEquals(State.Taken, way.now)
        advanceTimeBy(OwnWay.CALL_MS - 1)
        assertEquals(State.Taken, way.now)
        advanceTimeBy(2)
        assertEquals(State.Free, way.now)
        // Whoever comes back and closes the page is through with it.
        way.enter(page)
        way.leave(page, toCall = true)
        way.enter(page)
        way.leave(page)
        assertEquals(State.Free, way.now)
    }

    @Test fun `the end of an old page takes nothing away from the new one`() = story { way ->
        val next = Any()
        way.enter(page)
        way.enter(next)
        way.leave(page)
        assertEquals(State.InFront, way.now)
        way.leave(next)
        way.leave(next, toCall = true)
        assertEquals(State.Free, way.now)
    }

    @Test fun `a silent SOS has rules of its own, a crash counts like a call for help`() = story { way ->
        sos.value = running(SosKind.Silent)
        assertEquals(State.Free, way.now)
        sos.value = running(SosKind.Crash)
        assertEquals(State.Taken, way.now)
    }
}
