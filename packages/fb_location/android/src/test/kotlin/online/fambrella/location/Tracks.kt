package online.fambrella.location

import java.util.Random
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

/** What can be measured at a place. */
internal enum class Sky {
    /** A park, a road, a deck. */
    Open,

    /** Between tall houses. */
    Street,

    /** Inside, with Wi-Fi networks around. */
    House,

    /** Inside, far from any Wi-Fi: only masts and a little of the satellites. */
    Farm,

    /** Deep inside or below the ground, where only Wi-Fi networks help. */
    Cellar,

    /** Nothing at all: a tunnel, or flight mode. */
    None,
}

/** Where a phone really is in one second of a made-up day. */
internal class Moment(
    val spot: Spot,
    val speed: Double,
    val heading: Double,
    val sky: Sky,
    val wifi: Long?,
    /** Whether it is carried about, also within one room. */
    val isCarried: Boolean,
)

/** A made-up day, put together from what people do. North is 0 degrees, east is 90. */
internal class Day(home: Spot = HOME) {
    val moments = ArrayList<Moment>()
    var here = home
        private set

    /** Seconds since the day began. */
    val now: Int get() = moments.size

    /** The phone lies on a table. */
    fun rests(minutes: Double, sky: Sky = Sky.House, wifi: Long? = null) = also {
        repeat((minutes * 60).toInt()) { moments += Moment(here, 0.0, 0.0, sky, wifi, false) }
    }

    /** Somebody walks about at home, with the phone in a pocket. */
    fun potters(minutes: Double, sky: Sky = Sky.House, wifi: Long? = null) = also {
        val middle = here
        repeat((minutes * 60).toInt()) { second ->
            val angle = second / 9.0
            val spot = Geo.beside(middle, 7 * cos(angle), 5 * sin(angle * 0.7))
            moments += Moment(spot, 0.7, Math.toDegrees(angle) % 360, sky, wifi, true)
        }
    }

    /** Goes straight on. Speeds up and slows down like a person or a car does. */
    fun goes(metres: Int, heading: Double, speed: Double, sky: Sky = Sky.Open, wifi: Long? = null) = also {
        val gain = if (speed < 4) 1.0 else 1.8
        var gone = 0.0
        var now = 0.0
        while (gone < metres) {
            val left = metres - gone
            now = minOf(speed, now + gain, maxOf(0.8, Math.sqrt(2 * gain * left)))
            gone += now
            val radians = heading * PI / 180
            here = Geo.beside(here, now * sin(radians), now * cos(radians))
            moments += Moment(here, now, heading, sky, wifi, true)
        }
    }

    fun walks(metres: Int, heading: Double, speed: Double = 1.35, sky: Sky = Sky.Open) = goes(metres, heading, speed, sky)

    /** Stands without moving, for example at a red light. */
    fun waits(seconds: Int, sky: Sky = Sky.Open, wifi: Long? = null) = rests(seconds / 60.0, sky, wifi)

    /** A drive through a town: red lights every now and then, and corners. */
    fun drives(metres: Int, heading: Double, kmh: Double = 50.0, everyM: Int = 600, stopSec: Int = 30) = also {
        var left = metres
        var turn = 20.0
        while (left > 0) {
            goes(minOf(left, everyM), heading + turn, kmh / 3.6)
            left -= everyM
            turn = -turn
            if (left > 0) waits(stopSec)
        }
    }

    companion object {
        val HOME = Spot(41.0082, 28.9784)
    }
}

/** Measures like a phone does: a little wrong, and in the same direction for a while. */
internal class Receiver(seed: Long = 1) {
    private val random = Random(seed)
    private var east = 0.0
    private var north = 0.0

    /** Wi-Fi databases are always wrong by the same way at the same place. */
    var wifiOffM = 18.0

    /** What Wi-Fi and masts believe to be here instead. */
    var lie: Spot? = null

    private fun noise(size: Double) = random.nextGaussian() * size

    /** A position from satellites, or null when none can be heard. */
    fun satellites(at: Long, there: Moment, sinceMs: Long): Fix? {
        val size = when (there.sky) {
            Sky.Open -> 3.0
            Sky.Street -> 8.0
            Sky.House, Sky.Farm -> 14.0
            Sky.Cellar, Sky.None -> return null
        }
        // The error of now is mostly the error of a moment ago.
        val keep = Math.exp(-sinceMs / 60_000.0)
        val fresh = size * Math.sqrt(1 - keep * keep)
        east = east * keep + noise(fresh)
        north = north * keep + noise(fresh)
        val isInside = there.sky == Sky.House || there.sky == Sky.Farm
        val doubt = if (isInside) 0.9 else 0.25
        return Fix(
            at = at,
            spot = Geo.beside(there.spot, east, north),
            accuracy = (size * (1.3 + random.nextDouble() * 0.6)).toFloat(),
            speed = maxOf(0.0, there.speed + noise(if (isInside) 0.35 else 0.12)).toFloat(),
            speedAccuracy = doubt.toFloat(),
            heading = there.heading.toFloat().takeIf { there.speed > 0.5 },
        )
    }

    /** A position from Wi-Fi networks and masts, or null when there is nothing. */
    fun network(at: Long, there: Moment): Fix? {
        lie?.let { return Fix(at, Geo.beside(it, noise(6.0), noise(6.0)), 25f) }
        return when (there.sky) {
            Sky.None -> null
            Sky.Farm -> Fix(at, Geo.beside(there.spot, 420 + noise(30.0), -260 + noise(30.0)), 900f)
            else -> Fix(at, Geo.beside(there.spot, wifiOffM + noise(6.0), noise(6.0)), (22 + random.nextInt(14)).toFloat())
        }
    }
}

/**
 * A phone around [Movement], with an Android that keeps its habits: the first position is an old one, satellites need
 * some seconds, the sensor for motion fires once and wants to be armed again, and the geofence comes late.
 */
internal class Phone(
    private val day: Day,
    private val receiver: Receiver = Receiver(),
    private val hasSensor: Boolean = true,
    private val hasFence: Boolean = true,
    /** Whether anybody knows where Wi-Fi networks and masts are. */
    private val hasNetwork: Boolean = true,
) {
    val movement = Movement()

    /** Everything it said, with the second in which it did. */
    val said = ArrayList<Pair<Int, Movement.Do>>()

    /** What it cost. */
    var satelliteSeconds = 0
        private set
    var networkFixes = 0
        private set
    var requests = 0
        private set

    var isOnline = true
    var pace = Pace()
        private set

    private var ask: Ask? = null
    private var askedAt = 0L
    private var dueAt = 0L
    private var isFirst = false
    private var lastFix: Fix? = null
    private var satellitesAt = 0L
    private var armedAt = 0
    private var carriedFor = 0
    private var fence: Rest? = null
    private var fenceAt = 0
    private var wifi: Long? = null

    val points: List<Movement.Do.Keep> get() = said.mapNotNull { it.second as? Movement.Do.Keep }

    fun pointsBetween(from: Int, to: Int) = points.filter { it.fix.at in at(from)..at(to) }

    fun notes(text: String) = said.filter { (it.second as? Movement.Do.Note)?.text == text }.map { it.first }

    /** Counts in the time of the phone, which was switched on some hours ago. */
    fun at(second: Int) = BOOT_MS + second * 1000L

    fun hear(second: Int, steps: List<Movement.Do>) {
        steps.forEach { said += second to it }
    }

    /** Begins with the day. [before] is what it knew before a restart. */
    fun start(before: Rest? = null, second: Int = 0) = also {
        hear(second, movement.onPace(at(second), pace))
        hear(second, movement.onStart(at(second), before))
        askAgain(second)
    }

    fun want(second: Int, next: Pace) {
        pace = next
        hear(second, movement.onPace(at(second), next))
        askAgain(second)
    }

    /** Lives through the day until [until], or to its end. */
    fun live(from: Int = 0, until: Int = day.now) = also {
        for (second in from until until) step(second)
    }

    private fun step(second: Int) {
        val now = at(second)
        val there = day.moments[second]
        if (there.wifi != wifi) {
            wifi = there.wifi
            hear(second, movement.onWifi(now, wifi))
        }
        senseMotion(second, there)
        watchFence(second, there)
        if (isOnline && second % PING_S == PING_S - 1) hear(second, movement.onPing(now))
        if (movement.wake.let { it != null && it <= now }) hear(second, movement.onTime(now))
        askAgain(second)
        measure(second, there)
        askAgain(second)
    }

    private fun senseMotion(second: Int, there: Moment) {
        carriedFor = if (there.isCarried) carriedFor + 1 else 0
        if (!hasSensor || second < armedAt || at(second) < movement.heedsMotionFrom || carriedFor < 8) return
        armedAt = second + 30
        carriedFor = 0
        hear(second, movement.onMotion(at(second)))
    }

    private fun watchFence(second: Int, there: Moment) {
        if (!hasFence) return
        val rest = movement.rest?.takeIf { it.isSure }
        if (rest?.fix?.spot != fence?.fix?.spot) {
            fence = rest
            fenceAt = second
        }
        val around = fence ?: return
        if ((second - fenceAt) % 150 != 149 || there.sky == Sky.None) return
        if (Geo.metres(around.fix.spot, there.spot) < 170) return
        fence = null
        hear(second, movement.onLeftFence(at(second)))
    }

    private fun askAgain(second: Int) {
        val wanted = movement.ask
        if (wanted == ask) return
        ask = wanted
        askedAt = at(second)
        isFirst = true
        requests++
        val warm = if (askedAt - satellitesAt < 2 * 3_600_000) 3_000 else 9_000
        dueAt = askedAt + when (wanted.effort) {
            Effort.Precise -> if (askedAt - satellitesAt < 20_000) minOf(wanted.everyMs, 1_000) else warm.toLong()
            Effort.Balanced -> 1_000L
            Effort.Free -> Long.MAX_VALUE / 2
        }
    }

    private fun measure(second: Int, there: Moment) {
        val now = at(second)
        val asked = ask ?: return
        if (asked.until.let { it != null && now >= it }) return
        if (asked.effort == Effort.Precise) satelliteSeconds++
        if (isFirst && asked.effort != Effort.Free) {
            isFirst = false
            lastFix?.let { hear(second, movement.onFix(it, now)) }
        }
        if (now < dueAt) return
        dueAt += asked.everyMs
        val fix = if (asked.effort == Effort.Precise) {
            receiver.satellites(now, there, now - satellitesAt)?.also { satellitesAt = now }
        } else {
            null
        } ?: receiver.network(now, there)?.takeIf { hasNetwork }?.also { networkFixes++ }
        if (fix == null) return
        lastFix = fix
        hear(second, movement.onFix(fix, now))
    }

    companion object {
        const val BOOT_MS = 5 * 3_600_000L
        const val PING_S = 360
    }
}
