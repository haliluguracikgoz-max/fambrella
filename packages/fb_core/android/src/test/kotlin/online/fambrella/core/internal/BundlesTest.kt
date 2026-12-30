package online.fambrella.core.internal

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import online.fambrella.core.FbChannel
import online.fambrella.core.Ring
import online.fambrella.core.internal.notify.Bundles
import online.fambrella.core.internal.notify.Tray.Item
import online.fambrella.core.internal.notify.Tray.Place

class BundlesTest {
    private val news = Bundles.of(FbChannel.Arrivals, Ring.Channel, asks = false)!!

    @Test
    fun `an emergency always stands alone`() {
        for (channel in FbChannel.entries) for (ring in listOf(Ring.Card, Ring.Alarm)) {
            assertNull(Bundles.of(channel, ring, asks = false), "$channel $ring")
        }
        assertNotEquals(Bundles.alone("sos:1"), Bundles.alone("sos:2"))
        assertTrue(Bundles.alone("sos:1") !in Bundles.shared)
    }

    @Test
    fun `a question stands alone and its answer is news`() {
        assertNull(Bundles.of(FbChannel.Checkin, Ring.Channel, asks = true))
        assertNotNull(Bundles.of(FbChannel.Checkin, Ring.Channel, asks = false))
    }

    /** Android bundles everything of an app that has six small groups, an SOS as well. */
    @Test
    fun `there are few shared groups`() {
        val used = FbChannel.entries.flatMap { c -> listOf(true, false).mapNotNull { Bundles.of(c, Ring.Channel, it) } }.toSet()
        assertEquals(Bundles.shared, used)
        assertTrue(used.size <= 3)
    }

    private fun item(tag: String, shownAt: Long, group: String, timeoutMs: Long = 0, urgent: Boolean = false) =
        Item(tag, shownAt, Place(group, timeoutMs, urgent), Unit)

    @Test
    fun `a heading goes with the last one below it`() {
        assertEquals(0, Bundles.endsIn(emptyList(), 1_000))
        assertEquals(0, Bundles.endsIn(listOf(item("a", 500, news, 4_000), item("b", 900, news)), 1_000))
        assertEquals(3_900, Bundles.endsIn(listOf(item("a", 500, news, 4_000), item("b", 900, news, 4_000)), 1_000))
        assertTrue(Bundles.endsIn(listOf(item("a", 0, news, 10)), 1_000) > 0)
    }

    @Test
    fun `old news makes room first, an emergency never`() {
        val sos = item("sos", 0, Bundles.alone("sos"), urgent = true)
        val question = item("question", 1, Bundles.alone("question"))
        val arrivals = (2L..Bundles.FULL - 2).map { item("arrival $it", it, news) }
        assertEquals(emptyList(), Bundles.surplus(arrivals + question + sos - arrivals.last()))
        assertEquals(listOf("arrival 2"), Bundles.surplus((arrivals + question + sos + item(news, 0, news)).shuffled()))
        val urgent = (1..Bundles.FULL).map { item("sos $it", 0, Bundles.alone("sos $it"), urgent = true) }
        assertEquals(listOf("question"), Bundles.surplus(urgent + question))
    }
}
