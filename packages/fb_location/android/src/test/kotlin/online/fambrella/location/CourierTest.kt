package online.fambrella.location

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import online.fambrella.core.HttpResult
import online.fambrella.core.LocPoint
import online.fambrella.core.text
import online.fambrella.core.toIso

@OptIn(ExperimentalCoroutinesApi::class)
class CourierTest {
    private val isWatched = MutableStateFlow(false)

    private fun TestScope.core(disk: FakeCore.Disk = FakeCore.Disk()) =
        FakeCore(backgroundScope, { currentTime }, disk)

    private fun TestScope.courier(core: FakeCore) =
        Courier(core, isWatched, elapsed = { currentTime }).also {
            it.start()
            runCurrent()
        }

    private fun point(second: Int) =
        LocPoint(FakeCore.START.plusSeconds(second.toLong()), 41.0, 29.0, accuracy = 10f, source = "moving")

    private fun crossing(second: Int): JsonObject = buildJsonObject {
        put("placeId", "school")
        put("kind", "enter")
        put("at", point(second).at.toIso())
    }

    private fun FakeCore.said() = heard.map { it.path.substringAfterLast('/') to it.items.size }
    private fun FakeCore.times() = heard.flatMap { it.items }.map { it.text("at")!! }

    @Test
    fun `a way without internet arrives in order, and the edge of a place behind it`() = runTest {
        val core = core().apply { answer = null }
        val courier = courier(core)
        repeat(250) {
            courier.take(point(it * 5), urgent = false)
            advanceTimeBy(5_000)
        }
        backgroundScope.launch { courier.take(listOf(crossing(1249))) }
        advanceTimeBy(60_000)
        assertEquals(emptyList(), core.said())

        core.answer = HttpResult.Ok(200, null)
        core.ping()
        advanceTimeBy(2_000)
        assertEquals(listOf("locations" to 100, "locations" to 100, "locations" to 50, "geofence" to 1), core.said())
        assertEquals(core.times().sorted(), core.times())
    }

    @Test
    fun `with internet an arrival is there at once, behind what has been waiting`() = runTest {
        val core = core()
        val courier = courier(core)
        courier.take(point(0), urgent = false)
        advanceTimeBy(30_000)
        assertEquals(emptyList(), core.said(), "nobody is in a hurry")
        courier.take(listOf(crossing(30)))
        advanceTimeBy(1_000)
        assertEquals(listOf("locations" to 1, "geofence" to 1), core.said())
    }

    @Test
    fun `a sign of life waits for the positions, but not for a server that is gone`() = runTest {
        val core = core().apply { answer = null }
        val courier = courier(core)
        courier.take(point(0), urgent = true)
        advanceTimeBy(300_000)
        val before = currentTime
        courier.flush()
        assertTrue(currentTime - before <= 20_000, "it took ${currentTime - before} ms")
        assertEquals(emptyList(), core.said())

        core.answer = HttpResult.Ok(200, null)
        courier.flush()
        assertEquals(listOf("locations" to 1), core.said())
        val empty = currentTime
        courier.flush()
        assertEquals(empty, currentTime, "with nothing to send nobody has to wait")
    }

    @Test
    fun `a process that ends loses nothing that was stored`() = runTest {
        val disk = FakeCore.Disk()
        val first = core(disk).apply { answer = null }
        val courier = courier(first)
        repeat(3) { courier.take(point(it), urgent = false) }
        courier.take(listOf(crossing(2)))
        courier.store()

        val second = core(disk)
        courier(second)
        advanceTimeBy(2_000)
        assertEquals(listOf("locations" to 3, "geofence" to 1), second.said())
        assertEquals(emptySet(), disk.files.keys, "what has arrived is not kept")
    }

    @Test
    fun `positions the server refuses are gone, an error on the way is no refusal`() = runTest {
        val core = core().apply { answer = HttpResult.Refused(503, null, null) }
        val courier = courier(core)
        courier.take(point(0), urgent = true)
        advanceTimeBy(1_000)
        // The page of a host while our server restarts.
        core.answer = HttpResult.Refused(404, null, null)
        advanceTimeBy(10_000)
        core.answer = HttpResult.Refused(400, "invalid_request", null)
        advanceTimeBy(60_000)
        val tries = core.heard.size
        assertTrue(tries >= 3)
        advanceTimeBy(3_600_000)
        assertEquals(tries, core.heard.size)
    }

    @Test
    fun `while the protection is stopped nothing leaves the phone`() = runTest {
        val core = core().apply { paused.value = true }
        val courier = courier(core)
        courier.take(point(0), urgent = true)
        courier.flush()
        advanceTimeBy(600_000)
        assertEquals(emptyList(), core.said())
        core.paused.value = false
        advanceTimeBy(2_000)
        assertEquals(listOf("locations" to 1), core.said())
    }

    @Test
    fun `when the licence has ended nothing leaves the phone, and nothing from then comes after it`() = runTest {
        val core = core().apply { answer = null }
        val courier = courier(core)
        courier.take(point(0), urgent = false)
        backgroundScope.launch { courier.take(listOf(crossing(0))) }
        core.turn(off = true)
        isWatched.value = true
        core.answer = HttpResult.Ok(200, null)
        core.ping()
        courier.take(point(10), urgent = true)
        courier.flush()
        advanceTimeBy(600_000)
        assertEquals(emptyList(), core.said())
        assertEquals(emptySet(), core.storage.files.keys)

        core.turn(off = false)
        advanceTimeBy(1_000)
        isWatched.value = false
        val words = core.heard.size
        courier.take(point(700), urgent = true)
        advanceTimeBy(1_000)
        assertEquals(listOf("locations" to 1), core.said().drop(words))
        assertEquals(listOf(point(700).at.toIso()), core.times())
    }

    @Test
    fun `an own SOS brings the position also without a licence, until it is over`() = runTest {
        val core = core().apply { turn(off = true) }
        val courier = courier(core)
        core.callForHelp()
        courier.take(point(0), urgent = true)
        advanceTimeBy(1_000)
        assertEquals(listOf("locations" to 1), core.said())
        core.sos.value = null
        courier.take(point(5), urgent = true)
        advanceTimeBy(600_000)
        assertEquals(1, core.heard.size)
    }

    @Test
    fun `while somebody watches the phone says something at least twice a minute`() = runTest {
        val core = core()
        courier(core)
        isWatched.value = true
        advanceTimeBy(300_000)
        assertTrue(core.heard.size in 10..12, "${core.heard.size} words in five minutes")
        isWatched.value = false
        val then = core.heard.size
        advanceTimeBy(300_000)
        assertFalse(core.heard.size > then + 1)
    }
}
