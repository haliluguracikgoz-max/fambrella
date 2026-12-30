package online.fambrella.location

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.IOException
import java.time.Duration
import java.time.Instant
import kotlin.math.roundToInt
import online.fambrella.core.LocPoint

/**
 * Positions that wait for the server, in order of time.
 *
 * They do not go through the queue of the core: that one sends call after call, and a day without internet would be a
 * thousand calls. Here up to a hundred positions travel together. Not thread-safe; one owner calls it.
 */
internal class TrackBuffer {
    private val points = ArrayList<LocPoint>()

    /** The moments of those that have just arrived. */
    private var sent: Set<Instant> = emptySet()

    val size: Int get() = points.size

    /**
     * Adds a position, unless it is there already or has just been sent: Google tells of the edge of a place with the
     * same measurement that is a point of the way.
     */
    fun add(point: LocPoint): Boolean {
        val index = points.binarySearchBy(point.at) { it.at }
        if (index >= 0 || point.at in sent) return false
        points.add(-index - 1, point)
        if (points.size > MOST) thinOut()
        return true
    }

    /**
     * What to send next: the oldest, because the server follows a way in order. With [newestFirst] the latest ones,
     * because in an emergency only they matter.
     */
    fun next(now: Instant, newestFirst: Boolean = false): List<LocPoint> {
        // The server drops them, too.
        val tooOld = now - KEEP
        points.removeAll { it.at < tooOld }
        return if (newestFirst) points.takeLast(BATCH) else points.take(BATCH)
    }

    /** They have arrived, or nobody wants them. */
    fun remove(batch: List<LocPoint>) {
        // Nothing was in it when somebody watches a phone that lies still.
        if (batch.isEmpty()) return
        val gone = batch.mapTo(HashSet()) { it.at }
        points.removeAll { it.at in gone }
        sent = gone
    }

    fun clear() = points.clear()

    /** Days without internet: a way with half as many positions is still the same way. */
    private fun thinOut() {
        var isKept = false
        val old = points.subList(0, MOST / 2)
        old.removeAll { point ->
            isKept = !isKept || point.motion == Motion.Still.id
            !isKept
        }
        if (points.size > MOST) points.removeAt(0)
    }

    /** For the disk, 25 bytes each. */
    fun toBytes(): ByteArray {
        val bytes = ByteArrayOutputStream(8 + points.size * 25)
        DataOutputStream(bytes).use { out ->
            out.writeByte(VERSION)
            out.writeInt(points.size)
            for (point in points) out.write(point)
        }
        return bytes.toByteArray()
    }

    private fun DataOutputStream.write(point: LocPoint) {
        writeLong(point.at.toEpochMilli())
        writeInt((point.lat * DEGREE).roundToInt())
        writeInt((point.lng * DEGREE).roundToInt())
        writeSmall(point.accuracy)
        writeSmall(point.speed)
        writeSmall(point.heading)
        writeSmall(point.altitude?.toFloat())
        val motion = Motion.entries.indexOfFirst { it.id == point.motion }.coerceAtLeast(0)
        val source = Source.entries.indexOfFirst { it.id == point.source }.coerceAtLeast(0)
        writeByte(motion or (source shl 3) or (if (point.mock) 64 else 0))
    }

    /** One decimal, or a number nobody measures for "unknown". */
    private fun DataOutputStream.writeSmall(value: Float?) {
        val tenths = value?.takeIf { it.isFinite() }?.let { (it * 10).roundToInt().coerceIn(-32_000, 32_000) }
        writeShort(tenths ?: UNKNOWN)
    }

    companion object {
        /** Together about 25 kB, a tenth of what the server takes at once. */
        const val BATCH = 100
        const val MOST = 3_000
        private val KEEP = Duration.ofHours(47)

        private const val VERSION = 1
        private const val DEGREE = 1e6
        private const val UNKNOWN = Short.MIN_VALUE.toInt()

        /** Reads what was stored. A broken file is an empty one: better a gap than no positions ever again. */
        fun read(bytes: ByteArray?): TrackBuffer = TrackBuffer().apply {
            if (bytes == null) return@apply
            try {
                val input = DataInputStream(ByteArrayInputStream(bytes))
                if (input.readByte().toInt() != VERSION) return@apply
                repeat(input.readInt()) { add(input.readPoint()) }
            } catch (_: IOException) {
                // What could be read counts.
            }
        }

        private fun DataInputStream.readPoint(): LocPoint {
            val at = Instant.ofEpochMilli(readLong())
            val lat = readInt() / DEGREE
            val lng = readInt() / DEGREE
            val accuracy = readSmall() ?: 0f
            val speed = readSmall()
            val heading = readSmall()
            val altitude = readSmall()?.toDouble()
            val kind = readUnsignedByte()
            val motion = Motion.entries.getOrElse(kind and 7) { Motion.Unknown }
            val source = Source.entries.getOrElse(kind shr 3 and 7) { Source.Moving }
            return LocPoint(at, lat, lng, accuracy, speed, heading, altitude, motion.id, source.id, kind and 64 != 0)
        }

        private fun DataInputStream.readSmall(): Float? = readShort().toInt().takeIf { it != UNKNOWN }?.let { it / 10f }
    }
}
