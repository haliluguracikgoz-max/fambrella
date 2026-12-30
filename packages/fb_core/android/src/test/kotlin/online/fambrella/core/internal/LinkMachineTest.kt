package online.fambrella.core.internal

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import online.fambrella.core.LinkReason
import online.fambrella.core.NetworkKind
import online.fambrella.core.internal.link.KeepaliveTuner
import online.fambrella.core.internal.link.LinkMachine
import online.fambrella.core.internal.link.LinkMachine.Do
import online.fambrella.core.internal.link.LinkMachine.Net

class LinkMachineTest {
    private val wifi = Net(1, NetworkKind.Wifi)
    private val mobile = Net(2, NetworkKind.Cellular)
    private val tuner = KeepaliveTuner()
    private val link = LinkMachine(tuner) { 0.0 }

    private fun List<Do>.opened(): Int = filterIsInstance<Do.Open>().single().id
    private fun List<Do>.closed(): List<Int> = filterIsInstance<Do.Close>().map { it.id }

    /** A connection that stands since [now]. */
    private fun connect(now: Long = 0, net: Net = wifi, keepalive: Int = 240): Int {
        link.onNetwork(now, net)
        val id = link.onWanted(true, now).opened()
        link.onWelcome(id, keepalive, now)
        assertEquals(id, link.upId)
        return id
    }

    @Test
    fun `connects as soon as there are a person and a network`() {
        assertTrue(link.onWanted(true, 0).isEmpty())
        assertEquals(LinkReason.NoNetwork, link.reason)
        val id = link.onNetwork(10, wifi).opened()
        assertEquals(NetworkKind.Wifi to 240, link.asked(id))
        link.onWelcome(id, 240, 500)
        assertNull(link.reason)
        assertEquals(LinkMachine.Wake(500 + 240_000 + 60_000, asleep = true), link.wake())
    }

    @Test
    fun `a missed ping means the line is dead, and it connects at once`() {
        val id = connect()
        assertTrue(link.onTime(299_999).isEmpty())
        val todo = link.onTime(300_000)
        assertEquals(listOf(id), todo.closed())
        assertEquals(LinkReason.Silent, link.reason)
        assertTrue(todo.opened() > id)
    }

    @Test
    fun `every ping moves the deadline`() {
        val id = connect()
        link.onHeard(id, ping = true, 240_000, 0)
        assertTrue(link.onTime(300_000).isEmpty())
        assertEquals(240_000L + 300_000, link.wake()!!.at)
    }

    @Test
    fun `it tries again with growing pauses, shorter while somebody looks at the phone`() {
        fun pauses(awake: Boolean): List<Long> {
            val link = LinkMachine(KeepaliveTuner()) { 0.0 }
            link.onAwake(awake, 0)
            link.onNetwork(0, wifi)
            var id = link.onWanted(true, 0).opened()
            var now = 0L
            return List(12) {
                link.onClosed(id, "refused", now)
                val at = link.wake()!!.at
                val pause = at - now
                now = at
                id = link.onTime(now).opened()
                pause / 1000
            }
        }
        assertEquals(listOf(1L, 2, 5, 10, 30, 60, 120, 120, 120, 120, 120, 120), pauses(awake = true))
        assertEquals(listOf(1L, 2, 5, 10, 30, 60, 120, 120, 300, 300, 600, 900), pauses(awake = false))
    }

    @Test
    fun `an attempt that hangs is given up`() {
        link.onNetwork(0, wifi)
        val id = link.onWanted(true, 0).opened()
        assertEquals(25_000L, link.wake()!!.at)
        assertEquals(listOf(id), link.onTime(25_000).closed())
        assertEquals(LinkReason.Unreachable, link.reason)
        assertEquals(26_000L, link.wake()!!.at)
    }

    @Test
    fun `without a network it waits, and starts over when there is one`() {
        val id = connect()
        assertEquals(listOf(id), link.onNetwork(1_000, null).closed())
        assertEquals(LinkReason.NoNetwork, link.reason)
        assertNull(link.wake())
        assertNotNull(link.onNetwork(500_000, wifi.copy(id = 7)).opened())
    }

    @Test
    fun `from Wi-Fi to mobile without a gap`() {
        val old = connect()
        val new = link.onNetwork(10_000, mobile).opened()
        assertEquals(old, link.upId)
        assertNull(link.reason)
        val todo = link.onWelcome(new, 240, 10_800)
        assertEquals(listOf(old), todo.closed())
        assertEquals(new, link.upId)
        // The server says good-bye to the old one as well. That must not end the new one.
        assertTrue(link.onBye(old, "replaced", 10_900).isEmpty())
        assertTrue(link.onClosed(old, "closed", 10_950).isEmpty())
        assertEquals(new, link.upId)
    }

    @Test
    fun `the good-bye for the old line may come before the greeting on the new one`() {
        val old = connect()
        val new = link.onNetwork(10_000, mobile).opened()
        link.onBye(old, "replaced", 10_500)
        assertNull(link.upId)
        assertEquals(10_000L + 25_000, link.wake()!!.at)
        link.onWelcome(new, 240, 10_800)
        assertEquals(new, link.upId)
        assertNull(link.reason)
    }

    @Test
    fun `back to the old network before the new line stands`() {
        val old = connect()
        val new = link.onNetwork(10_000, mobile).opened()
        assertEquals(listOf(new), link.onNetwork(10_200, wifi).closed())
        assertEquals(old, link.upId)
    }

    @Test
    fun `a server that restarts is given a moment, and nothing hurries it`() {
        val link = LinkMachine(tuner) { 0.5 }
        link.onNetwork(0, wifi)
        val id = link.onWanted(true, 0).opened()
        link.onWelcome(id, 240, 0)
        link.onBye(id, "restart", 5_000)
        assertEquals(LinkReason.Restarting, link.reason)
        assertEquals(15_000L, link.wake()!!.at)
        assertTrue(link.onNudge("screen", 6_000).isEmpty())
        link.onTime(15_000).opened()
    }

    @Test
    fun `two phones with the same session do not fight`() {
        val id = connect()
        link.onBye(id, "replaced", 1_000)
        assertEquals(LinkReason.Replaced, link.reason)
        assertEquals(61_000L, link.wake()!!.at)
        assertTrue(link.onNudge("screen", 10_000).isEmpty())
        link.onNudge(LinkMachine.NUDGE_APP, 10_000).opened()
    }

    @Test
    fun `a refused phone asks whether that is final and tries again later`() {
        link.onNetwork(0, wifi)
        val id = link.onWanted(true, 0).opened()
        val todo = link.onRefused(id, 100)
        assertTrue(Do.CheckSession in todo)
        assertEquals(LinkReason.Refused, link.reason)
        assertEquals(60_100L, link.wake()!!.at)
        // Another network does not change that.
        assertTrue(link.onNetwork(1_000, mobile).filterIsInstance<Do.Open>().isEmpty())
        val up = connectAgain(60_100)
        assertTrue(Do.CheckSession in link.onBye(up, "revoked", 70_000))
    }

    private fun connectAgain(now: Long): Int = link.onTime(now).opened().also { link.onWelcome(it, 240, now) }

    @Test
    fun `an occasion to look asks a quiet line and leaves a fresh one alone`() {
        val id = connect()
        assertTrue(link.onNudge("unlock", 30_000).isEmpty())
        assertEquals(Do.Probe(id), link.onNudge("unlock", 60_000).single())
        // Once is enough until there is an answer.
        assertTrue(link.onNudge("unlock", 61_000).isEmpty())
        link.onHeard(id, ping = false, 61_500, 0)
        assertEquals(id, link.upId)
        link.onNudge("unlock", 200_000)
        assertEquals(listOf(id), link.onSilent(id, 210_000).closed())
    }

    @Test
    fun `an occasion to look ends the waiting`() {
        link.onNetwork(0, wifi)
        val id = link.onWanted(true, 0).opened()
        repeat(6) { link.onClosed(link.onTime(Long.MAX_VALUE / 4).filterIsInstance<Do.Open>().firstOrNull()?.id ?: id, "x", 1_000L * it) }
        link.onNudge("charger", 50_000).opened()
    }

    @Test
    fun `signed out or paused there is no connection, no timer and an honest reason`() {
        val id = connect()
        assertEquals(listOf(id), link.onWanted(false, 1_000, LinkReason.Paused).closed())
        assertEquals(LinkReason.Paused, link.reason)
        assertNull(link.wake())
        assertTrue(link.onNudge("app", 2_000).isEmpty())
        assertTrue(link.onNetwork(3_000, mobile).isEmpty())
        link.onWanted(true, 4_000).opened()
    }

    @Test
    fun `the interval grows while the network allows it and shrinks when a line dies`() {
        val id = connect()
        var now = 0L
        var told: Do.Tell? = null
        while (told == null) {
            now += 240_000
            told = link.onHeard(id, ping = true, now, now).filterIsInstance<Do.Tell>().firstOrNull()
        }
        assertEquals(720_000L, now)
        assertEquals(300, told.keepaliveSec)
        assertEquals(300, link.keepaliveSec)
        val dead = link.onTime(now + 360_000)
        assertEquals(NetworkKind.Wifi to 240, link.asked(dead.opened()))
    }

    @Test
    fun `an interval the server insists on is left alone`() {
        val id = connect(keepalive = 20)
        repeat(20) { assertTrue(link.onHeard(id, ping = true, 20_000L * it, 0).isEmpty()) }
        assertEquals(20, link.keepaliveSec)
        assertEquals(240, tuner.ask(NetworkKind.Wifi))
    }

    @Test
    fun `a line that breaks again and again does not keep the phone busy`() {
        link.onNetwork(0, wifi)
        var id = link.onWanted(true, 0).opened()
        var now = 0L
        val pauses = List(27) {
            link.onWelcome(id, 240, now)
            link.onClosed(id, "reset", now + 1_000)
            val at = link.wake()!!.at
            val pause = at - now - 1_000
            now = at
            id = link.onTime(now).opened()
            pause / 1000
        }
        assertEquals(listOf(1L, 2, 5) + List(17) { 10L } + listOf(30L, 60) + List(5) { 120L }, pauses)
    }

    @Test
    fun `a line that breaks at once after a long outage is back soon`() {
        link.onAwake(false, 0)
        link.onNetwork(0, wifi)
        var id = link.onWanted(true, 0).opened()
        var now = 0L
        repeat(12) {
            link.onClosed(id, "refused", now)
            now = link.wake()!!.at
            id = link.onTime(now).opened()
        }
        link.onWelcome(id, 240, now)
        link.onClosed(id, "reset", now + 8_000)
        assertEquals(10_000, link.wake()!!.at - now - 8_000)
    }

    @Test
    fun `old connections and wrong numbers change nothing`() {
        val id = connect()
        for (event in listOf<() -> List<Do>>(
            { link.onClosed(99, "x", 1) },
            { link.onHeard(99, ping = true, 1, 1) },
            { link.onSilent(99, 1) },
            { link.onRefused(99, 1) },
            { link.onBye(99, "restart", 1) },
            { link.onWelcome(99, 10, 1) },
        )) assertTrue(event().isEmpty())
        assertEquals(id, link.upId)
        assertIs<LinkMachine.Wake>(link.wake())
    }
}
