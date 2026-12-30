package online.fambrella.wear

import java.time.Duration
import java.time.Instant
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import online.fambrella.core.SosEnd
import online.fambrella.core.SosKind
import org.junit.Test

class WatchSosTest {
    private val alert = FakeAlert()
    private var now = START
    private val pressed: Instant = Instant.parse("2026-12-30T06:00:00Z")

    private fun TestScope.core() = FakeCore(backgroundScope) { now }.also { it.ports.alert = alert }

    @Test
    fun `a call from the watch starts with its own id and the time it was made`() = runTest {
        assertTrue(WatchSos(core()).start("w-1", SosKind.Sos, pressed))
        assertEquals(listOf("start sos w-1 at 2026-12-30T06:00:00Z"), alert.done)
    }

    @Test
    fun `a call that comes again starts nothing, not even when it is over or the phone has started again`() = runTest {
        val core = core()
        val sos = WatchSos(core)
        List(3) { async { sos.start("w-1", SosKind.Sos, pressed) } }.awaitAll()
        assertEquals(1, alert.done.size)
        alert.endSos("w-1", SosEnd.Safe)
        assertTrue(sos.start("w-1", SosKind.Sos, pressed))
        assertTrue(WatchSos(core).start("w-1", SosKind.Sos, pressed))
        assertEquals(listOf("start sos w-1 at $pressed", "end w-1 safe"), alert.done)
    }

    @Test
    fun `a silent call becomes loud under the same id, and never the other way round`() = runTest {
        val sos = WatchSos(core())
        sos.start("w-1", SosKind.Silent, null)
        assertTrue(alert.quiet.value)
        sos.start("w-1", SosKind.Sos, null)
        assertFalse(alert.quiet.value)
        sos.start("w-1", SosKind.Silent, null)
        assertEquals(listOf("start silent w-1", "start sos w-1"), alert.done)
    }

    @Test
    fun `whoever presses SOS after a silent one is over gets help, although the watch still uses the old id`() = runTest {
        val sos = WatchSos(core())
        sos.start("w-1", SosKind.Silent, null)
        alert.endSos("w-1", SosEnd.Safe)
        sos.start("w-1", SosKind.Sos, null)
        val fresh = alert.sos.value!!
        assertEquals(SosKind.Sos, fresh.kind)
        // The server has closed the old one and would tell nobody.
        assertNotEquals("w-1", fresh.id)
        // It comes again, and the person ends it on the watch.
        sos.start("w-1", SosKind.Sos, null)
        sos.end("w-1", SosEnd.Mistake)
        assertEquals("end ${fresh.id} mistake", alert.done.last())
        assertEquals(4, alert.done.size)
    }

    @Test
    fun `an SOS that is running on the phone is the one the watch means`() = runTest {
        alert.startSos(SosKind.Silent, id = "p-1")
        val sos = WatchSos(core())
        sos.start("w-1", SosKind.Sos, null)
        assertEquals("p-1", alert.sos.value?.id)
        assertEquals(SosKind.Sos, alert.sos.value?.kind)
        sos.end("w-1", SosEnd.Safe)
        assertEquals("end p-1 safe", alert.done.last())
    }

    @Test
    fun `an end that overtakes its beginning keeps it from starting`() = runTest {
        val sos = WatchSos(core())
        assertTrue(sos.end("w-1", SosEnd.Mistake))
        assertTrue(sos.start("w-1", SosKind.Sos, pressed))
        // The server may know it all the same.
        assertEquals(listOf("end w-1 mistake"), alert.done)
    }

    @Test
    fun `nobody has to wait for help because of a file`() = runTest {
        val core = core()
        core.storage.files["wear-sos"] = """{ "calls": [{ "id": 7 }, """
        core.storage.broken = true
        assertTrue(WatchSos(core).start("w-1", SosKind.Sos, null))
        assertEquals(listOf("start sos w-1"), alert.done)
    }

    @Test
    fun `it remembers for two days and then forgets`() = runTest {
        val core = core()
        val sos = WatchSos(core)
        sos.start("w-1", SosKind.Sos, null)
        alert.endSos("w-1", SosEnd.Safe)
        now += Duration.ofHours(49)
        sos.start("w-2", SosKind.Sos, null)
        assertFalse("w-1" in core.storage.files.getValue("wear-sos"))
        sos.forget()
        assertTrue(core.storage.files.isEmpty())
    }

    @Test
    fun `without the part that calls for help the answer is no`() = runTest {
        val core = FakeCore(backgroundScope)
        assertFalse(WatchSos(core).start("w-1", SosKind.Sos, null))
        assertFalse(WatchSos(core).end("w-1", SosEnd.Safe))
        assertTrue(core.storage.files.isEmpty())
    }
}
