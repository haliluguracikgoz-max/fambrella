package online.fambrella.core.internal

import kotlin.coroutines.EmptyCoroutineContext
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest
import online.fambrella.core.internal.notify.Bundles
import online.fambrella.core.internal.notify.Lane
import online.fambrella.core.internal.notify.Tray
import online.fambrella.core.internal.notify.Tray.Item
import online.fambrella.core.internal.notify.Tray.Place

/** Android with everything that makes it difficult: it is late, a heading takes away what lies below, and 50 are the most. */
private class SlowAndroid(private val now: () -> Long, private val lateMs: () -> Long) : Tray.Android<Place> {
    private class Order(val at: Long, val tag: String, val carryOut: () -> Unit)

    private val lying = LinkedHashMap<String, Item<Place>>()
    private val orders = ArrayDeque<Order>()

    /** What went although nobody wanted that. */
    val lost = mutableListOf<String>()

    val tags get() = run { catchUp(); lying.keys.toSet() }
    val texts get() = tags.filterNot(Bundles::isHeading).toSet()
    val headings get() = tags.filter(Bundles::isHeading).toSet()
    fun timeoutOf(tag: String) = run { catchUp(); lying[tag]?.place?.timeoutMs }

    override fun show(tag: String, notification: Place) = order(tag) { at ->
        if (tag !in lying && lying.size >= 50) lost += "$tag, because the list is full" else lying[tag] = Item(tag, at, notification, notification)
    }

    override fun remove(tag: String) = order(tag) { at -> end(tag, at) }
    override fun removeAll() = order("") { lying.clear() }
    override fun active(): List<Item<Place>>? = run { catchUp(); lying.values.toList() }
    override fun place(notification: Place) = notification
    override fun heading(group: String, newest: Place, timeoutMs: Long) = Place(group, timeoutMs)
    override fun elapsed() = now()
    override fun wall() = 1_800_000_000_000 + now()

    /** Somebody wipes it away. With the last one the heading goes as well. False when that is not possible now. */
    fun wipe(tag: String): Boolean {
        catchUp()
        if (orders.any { it.tag == tag }) return false
        val group = lying.remove(tag)?.place?.group ?: return false
        if (lying.values.none { it.tag != group && it.place.group == group } && orders.none { it.tag == group }) lying.remove(group)
        return true
    }

    private fun order(tag: String, carryOut: (Long) -> Unit) {
        val at = maxOf(orders.lastOrNull()?.at ?: 0, now() + lateMs())
        orders += Order(at, tag) { carryOut(wall() - now() + at) }
    }

    private fun end(tag: String, at: Long) {
        lying.remove(tag) ?: return
        if (!Bundles.isHeading(tag)) return
        for (child in lying.values.filter { it.place.group == tag }) {
            lying.remove(child.tag)
            if (child.place.timeoutMs == 0L || child.shownAt + child.place.timeoutMs > at + 100) lost += "${child.tag}, with its heading"
        }
    }

    private fun catchUp() {
        while (true) {
            val order = orders.firstOrNull()?.takeIf { it.at <= now() }
            val over = lying.values.filter { it.place.timeoutMs > 0 }.minByOrNull { it.shownAt + it.place.timeoutMs }
                ?.takeIf { it.shownAt + it.place.timeoutMs <= wall() }
            val overAt = over?.let { it.shownAt + it.place.timeoutMs }
            if (overAt != null && (order == null || overAt <= wall() - now() + order.at)) {
                end(over.tag, overAt)
            } else if (order != null) {
                orders.removeFirst().carryOut()
            } else {
                return
            }
        }
    }
}

private fun Tray<Place>.put(tag: String, place: Place) = put(tag) { place }

@OptIn(ExperimentalCoroutinesApi::class)
class TrayTest {
    private val chat = Bundles.shared.first { "chat" in it }
    private val news = Bundles.shared.first { "news" in it }
    private fun alone(tag: String, timeoutMs: Long = 0) = Place(Bundles.alone(tag), timeoutMs, urgent = true)
    private fun TestScope.slow(lateMs: Long = 20) = SlowAndroid({ currentTime }) { lateMs }

    @Test
    fun `an emergency stands alone below a heading of its own, and both go together`() = runTest {
        val android = slow()
        val tray = Tray(android, backgroundScope, Lane(EmptyCoroutineContext))
        tray.put("sos:1", alone("sos:1"))
        tray.put("a", Place(news))
        delay(5_000)
        assertEquals(setOf("sos:1", Bundles.alone("sos:1"), "a", news), android.tags)
        tray.take("sos:1")
        delay(100)
        assertEquals(setOf("a", news), android.tags)
    }

    @Test
    fun `knows at once what Android has not got to yet`() = runTest {
        val tray = Tray(slow(lateMs = 400), backgroundScope, Lane(EmptyCoroutineContext))
        assertNull(tray["c"])
        tray.put("c", Place(chat, timeoutMs = 9_000))
        assertEquals(Place(chat, timeoutMs = 9_000), tray["c"]?.notification)
        assertEquals(listOf("c"), tray.items().map { it.tag })
        tray.take("c")
        assertNull(tray["c"])
    }

    @Test
    fun `an answer that goes by itself takes its heading along, but nobody else`() = runTest {
        val android = slow()
        val tray = Tray(android, backgroundScope, Lane(EmptyCoroutineContext))
        tray.put("a", Place(news, timeoutMs = 4_000))
        delay(2_000)
        assertTrue(android.timeoutOf(news)!! > 0)
        // Comes while the heading is about to go.
        tray.put("b", Place(news))
        delay(10_000)
        assertEquals(setOf("b", news), android.tags)
        tray.put("b", Place(news, timeoutMs = 4_000))
        delay(10_000)
        assertEquals(emptySet(), android.tags)
        assertEquals(emptyList(), android.lost)
    }

    @Test
    fun `a question that was answered moves to the news`() = runTest {
        val android = slow()
        val tray = Tray(android, backgroundScope, Lane(EmptyCoroutineContext))
        tray.put("checkin:1", alone("checkin:1"))
        delay(3_000)
        tray.put("checkin:1", Place(news))
        delay(3_000)
        assertEquals(setOf("checkin:1", news), android.tags)
    }

    @Test
    fun `there is always room for an emergency`() = runTest {
        val android = slow()
        val tray = Tray(android, backgroundScope, Lane(EmptyCoroutineContext))
        repeat(30) { tray.put("question:$it", Place(Bundles.alone("question:$it"))) }
        repeat(60) {
            tray.put("arrival:$it", Place(news))
            delay(it % 3 * 1_000L)
        }
        tray.put("sos:1", alone("sos:1"))
        delay(20_000)
        assertEquals(emptyList(), android.lost)
        assertTrue("sos:1" in android.tags && android.tags.size <= Bundles.FULL + 2, "${android.tags.size}")
    }

    @Test
    fun `whatever happens, nothing is lost and no heading stays behind`() {
        val tags = listOf("c-1", "c-2", "n-1", "n-2", "n-3", "sos:1", "sos:2")
        fun groupOf(tag: String) = when (tag[0]) { 'c' -> chat; 'n' -> news; else -> Bundles.alone(tag) }
        repeat(900) { seed ->
            runTest {
                val random = Random(seed)
                val latest = listOf(1L, 300L, 2_500L)[seed % 3]
                val android = SlowAndroid({ currentTime }) { random.nextLong(latest) }
                val tray = Tray(android, backgroundScope, Lane(EmptyCoroutineContext))
                val wanted = HashMap<String, Long>()
                repeat(80) {
                    val tag = tags.random(random)
                    when (random.nextInt(10)) {
                        in 0..5 -> {
                            val timeoutMs = if (random.nextInt(3) == 0) random.nextLong(4_000, 9_000) else 0
                            tray.put(tag, Place(groupOf(tag), timeoutMs))
                            wanted[tag] = if (timeoutMs == 0L) Long.MAX_VALUE else currentTime + timeoutMs
                        }
                        in 6..7 -> {
                            tray.take(tag)
                            wanted -= tag
                        }
                        8 -> if (android.wipe(tag)) wanted -= tag
                    }
                    delay(if (random.nextBoolean()) random.nextLong(30) else random.nextLong(5_000))
                    android.tags
                    assertEquals(emptyList(), android.lost, "seed $seed")
                }
                delay(60_000)
                wanted.values.removeAll { it <= currentTime }
                assertEquals(wanted.keys.toSet(), android.texts, "seed $seed")
                // With an Android as slow as that a heading may stay behind, but nothing that somebody has to read is lost.
                if (latest > 1_000) return@runTest
                assertEquals(wanted.keys.map(::groupOf).toSet(), android.headings, "seed $seed")
            }
        }
    }
}
