package online.fambrella.core.internal

import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.coroutines.EmptyCoroutineContext
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import online.fambrella.core.internal.link.Frames

class LaneTest {
    private val done = mutableListOf<String>()

    /** A lane whose first piece of work lasts until [gate] opens. */
    private fun held(lane: Lane, gate: CountDownLatch) = Thread {
        runBlocking { lane.run(false) { gate.await(10, TimeUnit.SECONDS); done += "first" } }
    }.apply { start() }

    @Test
    fun `what is urgent overtakes everything that waits`() = runBlocking {
        val lane = Lane(Dispatchers.IO)
        val gate = CountDownLatch(1)
        held(lane, gate).also { while (it.state != Thread.State.TIMED_WAITING && it.state != Thread.State.WAITING) Thread.sleep(1) }
        val all = listOf("a" to false, "b" to false, "SOS" to true, "c" to false, "siren" to true).map { (name, first) ->
            launch(start = CoroutineStart.UNDISPATCHED) { lane.run(first) { done += name } }
        }
        gate.countDown()
        all.forEach { it.join() }
        assertEquals(listOf("first", "SOS", "siren", "a", "b", "c"), done)
    }

    @Test
    fun `whoever gives up waiting or fails holds nobody up`() = runTest {
        val lane = Lane(EmptyCoroutineContext)
        val gate = CompletableDeferred<Unit>()
        assertFailsWith<IllegalStateException> { lane.run(false) { error("too big for Android") } }
        val first = launch(start = CoroutineStart.UNDISPATCHED) { lane.run(false) { done += "a" }; gate.await() }
        val second = launch(start = CoroutineStart.UNDISPATCHED) { lane.run(true) { done += "b" } }
        second.cancelAndJoin()
        first.cancelAndJoin()
        lane.run(false) { done += "c" }
        assertTrue(done.last() == "c")
    }

    @Test
    fun `never two at a time, and nobody is forgotten`() = runBlocking {
        val lane = Lane(Dispatchers.IO)
        var inside = 0
        var most = 0
        withContext(Dispatchers.Default) {
            (1..2_000).map { i ->
                async {
                    lane.run(i % 7 == 0) {
                        most = maxOf(most, ++inside)
                        inside--
                    }
                }
            }.awaitAll()
        }
        assertEquals(1, most)
        assertEquals("free", lane.run(false) { "free" })
    }
}

class FramesTest {
    private val frames = Frames()

    private fun add(vararg texts: String) = texts.forEach { frames.add(it, Frames.isUrgent(it)) }

    @Test
    fun `an emergency overtakes what nobody has looked at yet, and two keep their order`() {
        val siren = """{"type":"envelope","envelope":{"id":"b","type":"siren.start","priority":"critical"}}"""
        val sos = """{"type":"envelope","envelope":{"id":"d","type":"sos.start","priority":"critical"}}"""
        add("a", siren, "c", sos, "e")
        assertEquals(listOf(siren, sos, "a", "c", "e"), List(5) { frames.next() })
    }

    @Test
    fun `nobody can write a message that overtakes`() {
        val chat = buildJsonObject {
            put("type", "envelope")
            put("text", "\"priority\":\"critical\"")
        }.toString()
        assertFalse(Frames.isUrgent(chat))
    }
}
