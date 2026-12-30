package online.fambrella.widget

import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import online.fambrella.core.Delivery
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class PressesTest {
    private val start = Instant.parse("2026-12-30T11:05:00Z")
    private val sent = mutableListOf<Answer?>()
    private var end = CompletableDeferred<Delivery>()

    private fun TestScope.presses() = Presses(backgroundScope, { start.plusMillis(currentTime) }) { answer ->
        sent += answer
        end.await()
    }

    private fun delivered(message: String? = null) = Delivery.Delivered(buildJsonObject {
        put("ok", true)
        message?.let { put("message", it) }
    })

    private val Presses.state get() = last.value?.state

    @Test
    fun `the button says at once that it is being sent, and then that it has arrived`() = runTest {
        val presses = presses()
        val press = launch { presses.press(null) }
        runCurrent()
        assertEquals(Press.State.Sending, presses.state)
        advanceTimeBy(300)
        end.complete(delivered("Ailene haber verildi"))
        press.join()
        assertEquals(Press(Press.State.Sent, start.plusMillis(300), "Ailene haber verildi"), presses.last.value)
        assertEquals(listOf<Answer?>(null), sent)
    }

    @Test
    fun `a trembling hand sends once`() = runTest {
        val presses = presses()
        repeat(3) { launch { presses.press(null) } }
        runCurrent()
        end.complete(delivered())
        testScheduler.advanceUntilIdle()
        assertEquals(1, sent.size)
    }

    @Test
    fun `without a connection it waits and says so, and later says that it has arrived`() = runTest {
        val presses = presses()
        presses.press(null)
        assertTrue(currentTime in 1_000..5_000, "the receiver has 9.5 seconds for this and for the picture")
        assertEquals(Press.State.Waiting, presses.state)
        advanceTimeBy(3 * 3_600_000)
        assertEquals(Press.State.Waiting, presses.state)
        end.complete(delivered())
        runCurrent()
        assertEquals(Press.State.Sent, presses.state)
        assertEquals(start.plusMillis(currentTime), presses.last.value?.since)
    }

    @Test
    fun `what was refused or came too late has not been sent`() = runTest {
        val presses = presses()
        end.complete(Delivery.Refused(410, "gone", "Bu soru kapandı"))
        presses.press(Answer("c-1", "ok-1", help = false))
        assertEquals(Press(Press.State.Failed, start, "Bu soru kapandı"), presses.last.value)
        end = CompletableDeferred(Delivery.Expired)
        presses.press(null)
        assertEquals(Press(Press.State.Failed, start), presses.last.value)
        assertTrue(presses.answered.value.isEmpty())
    }

    @Test
    fun `a question counts as answered only when the server has the answer`() = runTest {
        val presses = presses()
        val answer = Answer("c-1", "ok-1", help = false)
        presses.press(answer)
        assertTrue(presses.answered.value.isEmpty())
        end.complete(delivered())
        runCurrent()
        assertEquals(setOf("c-1"), presses.answered.value)
        assertEquals(listOf<Answer?>(answer), sent)
    }

    @Test
    fun `a call for help that has become an SOS leaves nothing behind`() = runTest {
        val presses = presses()
        val press = launch { presses.press(Answer("c-1", "help-1", help = true)) }
        advanceTimeBy(8_000)
        assertEquals(Press.State.Waiting, presses.state)
        end.complete(Delivery.Waiting)
        runCurrent()
        assertNull(presses.last.value)
        press.join()
    }

    @Test
    fun `a new press takes over from one that still waits`() = runTest {
        val presses = presses()
        val first = end
        presses.press(null)
        end = CompletableDeferred()
        val second = launch { presses.press(null) }
        runCurrent()
        first.complete(Delivery.Expired)
        runCurrent()
        assertEquals(Press.State.Sending, presses.state)
        end.complete(delivered())
        second.join()
        assertEquals(Press.State.Sent, presses.state)
    }

    @Test
    fun `an answer from before a restart is still followed`() = runTest {
        val presses = presses()
        presses.resume { end.await() }
        assertEquals(Press.State.Waiting, presses.state)
        end.complete(delivered())
        runCurrent()
        assertEquals(Press.State.Sent, presses.state)
    }

    @Test
    fun `whoever signs in next sees nothing of it`() = runTest {
        val presses = presses()
        presses.press(Answer("c-1", "ok-1", help = false))
        presses.forget()
        end.complete(delivered())
        runCurrent()
        assertNull(presses.last.value)
        assertTrue(presses.answered.value.isEmpty())
    }
}
