package online.fambrella.location

import java.time.Duration
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import online.fambrella.core.LocPoint

class TrackBufferTest {
    private val start = Instant.parse("2026-12-30T08:00:00Z")

    private fun point(second: Long, motion: Motion = Motion.Walking) = LocPoint(
        at = start.plusSeconds(second),
        lat = 41.008213,
        lng = -28.978412,
        accuracy = 4.3f,
        speed = 1.4f,
        heading = 271.5f,
        altitude = 38.5,
        motion = motion.id,
        source = Source.Moving.id,
    )

    private fun TrackBuffer.seconds(newestFirst: Boolean = false) =
        next(start.plusSeconds(3600), newestFirst).map { Duration.between(start, it.at).seconds }

    @Test
    fun `positions leave in order of time, whatever order they came in`() {
        val buffer = TrackBuffer()
        listOf(30L, 90, 60, 60, 10).forEach { buffer.add(point(it)) }
        assertEquals(listOf(10L, 30, 60, 90), buffer.seconds())
    }

    @Test
    fun `what has just been sent is not sent once more`() {
        val buffer = TrackBuffer()
        assertTrue(buffer.add(point(30)))
        buffer.remove(buffer.next(start))
        buffer.remove(emptyList())
        assertFalse(buffer.add(point(30, Motion.Unknown)))
        assertTrue(buffer.add(point(31)))
        assertEquals(listOf(31L), buffer.seconds())
    }

    @Test
    fun `a day without internet leaves in batches, and in an emergency the latest go first`() {
        val buffer = TrackBuffer()
        repeat(250) { buffer.add(point(it * 10L)) }
        assertEquals(0L, buffer.seconds().first())
        assertEquals(TrackBuffer.BATCH, buffer.seconds().size)
        assertEquals(2490L, buffer.seconds(newestFirst = true).last())
        buffer.remove(buffer.next(start))
        assertEquals(150, buffer.size)
        assertEquals(1000L, buffer.seconds().first())
    }

    @Test
    fun `what is too old for the server is not sent`() {
        val buffer = TrackBuffer()
        buffer.add(point(0))
        buffer.add(point(7200))
        assertEquals(1, buffer.next(start.plus(Duration.ofHours(48))).size)
        assertEquals(1, buffer.size)
    }

    @Test
    fun `after days without internet every second position goes, but every rest stays`() {
        val buffer = TrackBuffer()
        repeat(TrackBuffer.MOST + 1) { buffer.add(point(it * 14L, if (it % 50 == 0) Motion.Still else Motion.Vehicle)) }
        assertTrue(buffer.size in 2200..2400, "${buffer.size}")
        val all = generateSequence { buffer.next(start).takeIf { it.isNotEmpty() }?.also(buffer::remove) }.flatten().toList()
        assertEquals(TrackBuffer.MOST / 50 + 1, all.count { it.motion == Motion.Still.id })
        assertEquals(all.sortedBy { it.at }, all)
        repeat(TrackBuffer.MOST * 2) { buffer.add(point(it * 900L, Motion.Still)) }
        assertEquals(TrackBuffer.MOST, buffer.size)
    }

    @Test
    fun `everything comes back from the disk`() {
        val buffer = TrackBuffer()
        val bare = LocPoint(start.plusMillis(1), -33.9, 151.2, 1500f, source = Source.Sos.id, mock = true)
        buffer.add(point(5, Motion.Vehicle))
        buffer.add(bare)
        val back = TrackBuffer.read(buffer.toBytes()).next(start)
        assertEquals(listOf(bare, point(5, Motion.Vehicle)), back)
        assertTrue(buffer.toBytes().size < 60)
    }

    @Test
    fun `a broken file costs only itself`() {
        assertEquals(0, TrackBuffer.read(null).size)
        assertEquals(0, TrackBuffer.read(byteArrayOf(9, 9, 9)).size)
        val whole = TrackBuffer().apply { repeat(4) { add(point(it * 10L)) } }.toBytes()
        assertEquals(3, TrackBuffer.read(whole.copyOf(whole.size - 5)).size)
    }
}
