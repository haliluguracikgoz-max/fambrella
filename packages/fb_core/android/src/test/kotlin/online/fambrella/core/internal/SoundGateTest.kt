package online.fambrella.core.internal

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertTrue
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancelChildren
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest
import online.fambrella.core.internal.notify.SoundGate
import online.fambrella.core.internal.notify.SoundGate.Companion.PATIENCE_MS
import online.fambrella.core.internal.notify.SoundGate.Companion.SECOND_MS

@OptIn(ExperimentalCoroutinesApi::class)
class SoundGateTest {
    private val shown = mutableListOf<String>()

    private fun TestScope.gate() = SoundGate { currentTime }
    private fun TestScope.show(what: String) {
        shown += "$what $currentTime"
    }

    @Test
    fun `messages alone never wait`() = runTest {
        val gate = gate()
        repeat(3) { gate.message { show("message") } }
        assertEquals(listOf("message 0", "message 0", "message 0"), shown)
    }

    @Test
    fun `nothing takes the second of an alarm that is not heard yet`() = runTest {
        val gate = gate()
        gate.message { show("message") }
        launch {
            delay(100)
            gate.alarm {
                show("alarm")
                delay(1_050)
                show("again")
            }
        }
        launch {
            delay(200)
            gate.message { show("message") }
        }
        launch {
            delay(300)
            gate.question { show("question") }
        }
        testScheduler.advanceUntilIdle()
        assertEquals(listOf("message 0", "alarm 100", "again 1150", "question ${SECOND_MS}", "message ${SECOND_MS}"), shown)
    }

    @Test
    fun `a question waits until the second of a message is over`() = runTest {
        val gate = gate()
        gate.message { show("message") }
        delay(200)
        launch { gate.question { show("question") } }
        delay(300)
        // What comes in between would take the second again.
        gate.message { show("message") }
        assertEquals(listOf("message 0", "question $SECOND_MS", "message $SECOND_MS"), shown)
    }

    @Test
    fun `on a slow phone a question does not wait for all the messages before it`() = runTest {
        val gate = gate()
        repeat(60) {
            launch {
                gate.message {
                    delay(700)
                    show("message")
                }
            }
        }
        launch {
            delay(1_000)
            gate.question { show("question") }
        }
        testScheduler.advanceUntilIdle()
        // The second message is on its way when the question comes, and its second has to be over.
        assertEquals(listOf("message 700", "message 1400", "question ${1_400 + SECOND_MS}"), shown.take(3))
        assertEquals(61, shown.size)
    }

    @Test
    fun `alone a question is heard at once`() = runTest {
        delay(50)
        gate().question { show("question") }
        assertEquals(listOf("question 50"), shown)
    }

    @Test
    fun `an alarm waits for nobody`() = runTest {
        val gate = gate()
        launch { gate.question { awaitCancellation() } }
        launch { gate.alarm { awaitCancellation() } }
        testScheduler.runCurrent()
        gate.alarm { show("alarm") }
        assertEquals(listOf("alarm 0"), shown)
        testScheduler.advanceTimeBy(1)
        coroutineContext.cancelChildren()
    }

    @Test
    fun `one that hangs or fails holds nobody up for good`() = runTest {
        val gate = gate()
        val hanging = launch { gate.alarm { awaitCancellation() } }
        testScheduler.runCurrent()
        gate.message { show("message") }
        assertEquals(listOf("message $PATIENCE_MS"), shown)
        hanging.cancel()
        assertFailsWith<IllegalStateException> { gate.alarm { error("no notifications here") } }
        val before = currentTime
        gate.message { show("message") }
        assertTrue(shown.last() == "message $before")
    }
}
