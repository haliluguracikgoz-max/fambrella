package online.fambrella.location.crash

import java.util.Random
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.ln
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.math.tan
import online.fambrella.location.Fix
import online.fambrella.location.Geo
import online.fambrella.location.Spot

/*
 * Made-up readings of a phone in a car, a train, a pocket. How hard a car is hit, how long that takes and how a phone
 * falls comes from published crash, braking and drop tests. How the phone moves about while that happens is simple
 * mechanics with assumed figures. Tests with these signals show that the logic is right, that it copes with slow,
 * coarse and missing data, and how far the limits are from the published figures. They do not show how many real
 * crashes are found, or how often it is wrong on real roads.
 */

private const val G = 9.80665

/** One step of the simulation, in seconds. The readings are taken from it afterwards. */
private const val STEP = 0.0002

internal fun Random.between(from: Double, to: Double) = from + nextDouble() * (to - from)

/** Random numbers around zero, made once because every reading needs three of them. */
private val noise = Random(1).let { r -> DoubleArray(1 shl 16) { r.nextGaussian() } }

internal class Vec(val x: Double, val y: Double, val z: Double) {
    operator fun plus(o: Vec) = Vec(x + o.x, y + o.y, z + o.z)
    operator fun times(k: Double) = Vec(x * k, y * k, z * k)
    infix fun cross(o: Vec) = Vec(y * o.z - z * o.y, z * o.x - x * o.z, x * o.y - y * o.x)
    val unit get() = this * (1 / sqrt(x * x + y * y + z * z))

    companion object {
        val ZERO = Vec(0.0, 0.0, 0.0)
        fun any(r: Random) = Vec(r.nextGaussian(), r.nextGaussian(), r.nextGaussian()).unit
    }
}

/** What the sensors of a phone can do. */
internal data class Phone(
    val rangeG: Double = 8.0,
    val hz: Double = 100.0,
    /** How unevenly the readings are spaced, as a share of the time between two of them. */
    val jitter: Double = 0.03,
    /** Loses the readings of up to 150 ms every second or so. */
    val holes: Boolean = false,
    val fixEverySec: Double = 1.0,
    /** How late the satellites notice a change of speed. Old phones needed up to two seconds. */
    val lagSec: Double = 0.4,
)

/**
 * What a phone feels for a moment, in g and in steps of [STEP]: a push on top of its own weight, and how much of that
 * weight is left. In free fall there is none.
 */
internal class Jolt(val push: List<Vec>, private val weight: DoubleArray, val turns: Boolean = false) {
    val seconds get() = push.size * STEP
    fun pushAt(step: Int) = push[step.coerceIn(push.indices)]
    fun weightAt(step: Int) = if (step in weight.indices) weight[step] else 1.0

    operator fun plus(next: Jolt) = Jolt(push + next.push, weight + next.weight, turns || next.turns)

    companion object {
        /** A phone that lies firmly and is pushed along with everything else. */
        fun firm(along: Vec, g: DoubleArray) = Jolt(g.map { along * it }, DoubleArray(g.size) { 1.0 })

        fun nothing(seconds: Double) = firm(Vec.ZERO, DoubleArray((seconds / STEP).toInt()))
    }
}

/** The push that changes the speed by [kmh] within [ms], as a bell of sin(t)^[shape], in g. */
internal fun bell(kmh: Double, ms: Double, shape: Int): DoubleArray {
    val steps = (ms / 1000 / STEP).toInt().coerceAtLeast(2)
    val raw = DoubleArray(steps) { sin(PI * (it + 0.5) / steps).pow(shape) }
    val scale = kmh / 3.6 / (raw.sum() * STEP) / G
    return DoubleArray(steps) { raw[it] * scale }
}

/** The same for a car that is hit in the side: at its hardest after 11 ms, then falling off. */
internal fun sideHit(kmh: Double, ms: Double): DoubleArray {
    val steps = (ms / 1000 / STEP).toInt()
    val top = (0.011 / STEP).toInt()
    val raw = DoubleArray(steps) { if (it < top) it.toDouble() / top else (steps - it).toDouble() / (steps - top) }
    val scale = kmh / 3.6 / (raw.sum() * STEP) / G
    return DoubleArray(steps) { raw[it] * scale }
}

/** Half a wave: a push that comes and goes. */
internal fun wave(g: Double, seconds: Double): DoubleArray = shake(g, 0.5 / seconds, seconds)

/** To and fro, [hz] times a second. */
internal fun shake(g: Double, hz: Double, seconds: Double) =
    DoubleArray((seconds / STEP).toInt()) { g * sin(2 * PI * hz * it * STEP) }

/** Something that gives way like a spring: how stiff it is for a given contact, and how much it swallows. */
private class Buffer(ms: Double, bounce: Double) {
    private val omega = PI / (ms / 1000)
    private val damping = -ln(bounce) / sqrt(PI * PI + ln(bounce) * ln(bounce))
    fun force(depth: Double, speed: Double) =
        if (depth <= 0) 0.0 else maxOf(0.0, omega * omega * depth + 2 * damping * omega * speed)
}

/** What a falling phone lands on: how long it takes to stop there, and how much it jumps. */
internal enum class Ground(val fromMs: Double, val toMs: Double, val fromBounce: Double, val toBounce: Double) {
    Floor(1.0, 3.0, 0.3, 0.6),
    Mat(3.0, 10.0, 0.2, 0.5),
    Cushion(30.0, 60.0, 0.05, 0.3);

    fun take(r: Random): Pair<Double, Double> = r.between(fromMs, toMs) to r.between(fromBounce, toBounce)
}

/** A phone that falls from [metres], tumbles, hits the ground and jumps until it lies still. */
internal fun fall(r: Random, metres: Double, onto: Ground, spin: Double = r.between(0.0, 8.0)): Jolt {
    val (ms, bounce) = onto.take(r)
    val ground = Buffer(ms, bounce)
    val push = ArrayList<Vec>()
    val weight = ArrayList<Double>()
    // The sensor does not sit in the middle of the phone, so a tumbling phone reads a little even in free fall.
    val tumble = spin * spin * r.between(0.01, 0.06) / G
    var axis = Vec.any(r)
    var side = Vec.any(r)
    var height = metres
    var speed = 0.0
    var wasDown = false
    while (push.size < 3 / STEP) {
        val force = ground.force(-height, -speed)
        speed += (force - G) * STEP
        height += speed * STEP
        val isDown = height < 0
        if (isDown && !wasDown) axis = Vec.any(r)
        if (!isDown && wasDown) side = Vec.any(r)
        wasDown = isDown
        push += if (isDown) axis * (force / G) else side * tumble
        weight += 0.0
        if (isDown && abs(speed) < 0.05 && abs(force - G) < 2) break
        if (!isDown && speed in 0.0..0.15 && height < 0.002 && push.size > 0.1 / STEP) break
    }
    return Jolt(push, weight.toDoubleArray(), turns = true)
}

/** Where the phone is when something hits the car. */
internal enum class Place {
    /** In a holder. It feels what the car feels. */
    Holder,

    /** In a pocket or a bag: carried along by something that gives way and swings. */
    Pocket,

    /** Loose on a seat or in a tray: it slides until something stops it, and falls down from there. */
    Loose,
}

/** What the phone feels when the car feels [car] along [along]. */
internal fun feel(r: Random, place: Place, car: DoubleArray, along: Vec): Jolt = when (place) {
    Place.Holder -> Jolt.firm(along, car)
    Place.Pocket -> Jolt.firm(along, swing(car, r.between(7.0, 36.0), r.between(0.1, 0.4)))
    Place.Loose -> slide(r, car, along)
}

/** A weight on a spring that swings [hz] times a second and comes to rest again. */
private fun swing(car: DoubleArray, hz: Double, damping: Double): DoubleArray {
    val omega = 2 * PI * hz
    var offset = 0.0
    var speed = 0.0
    return DoubleArray(car.size + (0.4 / STEP).toInt()) {
        val push = omega * omega * offset + 2 * damping * omega * speed
        speed += (car.getOrElse(it) { 0.0 } * G - push) * STEP
        offset += speed * STEP
        push / G
    }
}

/** Slides with some grip to the edge of the seat, flies on, hits something within 90 cm and falls down. */
private fun slide(r: Random, car: DoubleArray, along: Vec): Jolt {
    val room = r.between(0.05, 0.9)
    val edge = r.between(0.0, 0.4)
    val grip = r.between(0.2, 0.6) * G
    val front = if (r.nextInt(4) == 0) Ground.Cushion else Ground.Mat
    val (ms, bounce) = front.take(r)
    val wall = Buffer(ms, bounce)
    var offset = 0.0
    var speed = 0.0
    var isOff = false
    val push = ArrayList<Vec>()
    val weight = ArrayList<Double>()
    val across = Vec.any(r)
    while (push.size < car.size + 0.25 / STEP) {
        val stop = wall.force(offset - room, speed) - wall.force(-offset, -speed)
        if (offset > edge) isOff = true
        val rub = if (isOff || abs(speed) < 1e-3) 0.0 else if (speed > 0) grip else -grip
        val carried = car.getOrElse(push.size) { 0.0 } * G
        speed += (carried - stop - rub) * STEP
        offset += speed * STEP
        push += (along * (stop + rub) + across * (abs(stop) * 0.2)) * (1 / G)
        weight += if (isOff) 0.0 else 1.0
    }
    val slid = Jolt(push, weight.toDoubleArray(), turns = true)
    return if (isOff) slid + fall(r, r.between(0.2, 0.5), Ground.Mat) else slid
}

/** What a phone recorded. Times are nanoseconds since it was switched on. */
internal class Recording(
    val at: LongArray,
    val x: FloatArray,
    val y: FloatArray,
    val z: FloatArray,
    val fixes: List<Fix>,
    val range: Float,
)

/** Puts a ride together piece by piece and then tells what the sensors of the phone have to say about it. */
internal class Ride(seed: Int, val phone: Phone = Phone()) {
    val random = Random(seed * 1_000_003L + 7)

    private class Leg(val from: Double, val to: Double, val v0: Double, val v1: Double, val shake: Double) {
        val slope get() = (v1 - v0) / (to - from)
        fun speedAt(t: Double) = v0 + slope * (t - from)
        fun metresAt(t: Double) = (v0 + speedAt(t)) / 2 * (t - from)
    }

    private class Pose(val since: Double, r: Random) {
        val up = Vec.any(r)
        val ahead = (up cross Vec.any(r)).unit
    }

    private val legs = ArrayList<Leg>()
    private val jolts = ArrayList<Pair<Double, Jolt>>()
    private val poses = arrayListOf(Pose(0.0, random))
    private val shadows = ArrayList<ClosedFloatingPointRange<Double>>()

    /** How bad the road is: metres per second squared at 50 km/h. */
    private val road = random.between(0.5, 1.5)
    private val idle = random.between(0.02, 0.2)

    /** The end of what has been put together so far, in seconds, and the speed there. */
    var now = 0.0
        private set
    var kmh = 0.0
        private set

    /** The track is a circle of this many metres. */
    var circle: Double? = null

    /** The readings begin here, to save time. The positions are there from the start. */
    var listensFrom = 0.0

    /** Which way the car drives and where the ground is, as the phone lies now. */
    val ahead get() = poses.last().ahead
    val up get() = poses.last().up
    val aside get() = ahead cross up

    fun go(seconds: Double, toKmh: Double = kmh, shake: Double? = null) = apply {
        val trembling = shake ?: maxOf(idle, road * (kmh + toKmh) / 2 / 50)
        legs += Leg(now, now + seconds, kmh / 3.6, toKmh / 3.6, trembling)
        now += seconds
        kmh = toKmh
    }

    /** Brakes with [g] until it goes [toKmh]. */
    fun brake(g: Double, toKmh: Double = 0.0) = go(maxOf(0.05, (kmh - toKmh) / 3.6 / (g * G)), toKmh)

    /** Changes the speed at once. The jolt that belongs to it is added on its own. */
    fun jump(toKmh: Double) = apply { kmh = toKmh }

    fun jolt(jolt: Jolt, late: Double = 0.0) = apply {
        jolts += now + late to jolt
        if (jolt.turns) poses += Pose(now + late + jolt.seconds, random)
    }

    /** No satellites from [from] on, for [seconds]. */
    fun shadow(from: Double, seconds: Double) = apply { shadows += from..from + seconds }

    private var leg = 0
    private fun legAt(t: Double): Leg {
        while (leg > 0 && t < legs[leg].from) leg--
        while (leg < legs.lastIndex && t >= legs[leg].to) leg++
        return legs[leg]
    }

    private fun slopeAt(t: Double) = (-2..2).sumOf { legAt((t + it * 0.06).coerceIn(0.0, now - 1e-6)).slope } / 5

    private fun metresAt(t: Double) = legs.sumOf { if (it.from < t) it.metresAt(minOf(t, it.to)) else 0.0 }

    private fun weight(t: Double): Vec {
        val pose = poses.last { it.since <= t }
        return pose.up + pose.ahead * (slopeAt(t) / G)
    }

    private fun clip(g: Double) = g.coerceIn(-phone.rangeG, phone.rangeG)

    fun record(): Recording {
        val most = ((now - listensFrom) * phone.hz * 1.3).toInt() + 10
        val at = LongArray(most)
        val out = List(3) { FloatArray(most) }
        var size = 0
        val filter = List(3) { LowPass(phone.hz / 2) }
        val ordered = jolts.sortedBy { it.first }
        var next = 0
        var last = listensFrom
        var t = listensFrom + 0.01
        var number = random.nextInt(noise.size)
        val axes = DoubleArray(3)
        while (t < now) {
            while (next < ordered.size && ordered[next].let { it.first + it.second.seconds + TAIL } < t) next++
            val open = ordered.getOrNull(next)?.takeIf { it.first <= t }
            val still = weight(t)
            var share = 1.0
            if (open == null) {
                set(axes, still)
                for (i in 0..2) filter[i].rest(axes[i])
            } else {
                val (since, jolt) = open
                val end = ((t - since) / STEP).toInt()
                for (step in ((maxOf(last, since) - since) / STEP).toInt() until end) {
                    val isOver = step >= jolt.push.size
                    share = if (isOver) 1.0 else jolt.weightAt(step)
                    set(axes, if (isOver) still else still * share + jolt.pushAt(step))
                    for (i in 0..2) filter[i].step(clip(axes[i]))
                }
                for (i in 0..2) axes[i] = filter[i].value
            }
            val shake = legAt(t).shake / sqrt(3.0) / G * share
            at[size] = ((START + t) * 1e9).toLong()
            for (i in 0..2) out[i][size] = (clip(axes[i] + noise[number++ and noise.lastIndex] * shake) * G).toFloat()
            size++
            last = t
            t += maxOf(0.2, 1 + phone.jitter * noise[number++ and noise.lastIndex]) / phone.hz
            if (phone.holes && random.nextInt(phone.hz.toInt()) == 0) t += random.between(0.03, 0.15)
        }
        val (x, y, z) = out.map { it.copyOf(size) }
        return Recording(at.copyOf(size), x, y, z, listFixes(), (phone.rangeG * G).toFloat())
    }

    private fun set(to: DoubleArray, v: Vec) {
        to[0] = v.x
        to[1] = v.y
        to[2] = v.z
    }

    private fun listFixes(): List<Fix> {
        val fixes = ArrayList<Fix>()
        var t = random.nextDouble() * phone.fixEverySec
        while (t < now) {
            if (shadows.none { t in it }) fixes += fixAt(t)
            t += phone.fixEverySec
        }
        return fixes
    }

    private fun fixAt(t: Double): Fix {
        val then = (t - phone.lagSec).coerceAtLeast(0.0)
        val accuracy = random.between(3.0, 12.0)
        val metres = metresAt(then)
        val error = accuracy / 2
        val round = circle?.let { it / 2 / PI }
        val east = if (round == null) metres else round * sin(metres / round)
        val north = if (round == null) 0.0 else round * cos(metres / round)
        val speed = maxOf(0.0, legAt(then).speedAt(then) + random.nextGaussian() * 0.3)
        return Fix(
            at = ((START + t) * 1000).toLong(),
            spot = Geo.beside(HOME, east + random.nextGaussian() * error, north + random.nextGaussian() * error),
            accuracy = accuracy.toFloat(),
            speed = (if (speed < 0.5) 0.0 else speed).toFloat(),
            speedAccuracy = random.between(0.2, 1.0).toFloat(),
        )
    }

    companion object {
        /** The phone was switched on this many seconds before the ride. */
        const val START = 500.0
        private const val TAIL = 0.06
        private val HOME = Spot(41.0, 29.0)
    }
}

/** What the sensor does to a reading before it hands it out: takes away what is too fast for its rate. */
private class LowPass(hz: Double) {
    private val k = tan(PI * hz * STEP)
    private val norm = 1 / (1 + sqrt(2.0) * k + k * k)
    private val b0 = k * k * norm
    private val a1 = 2 * (k * k - 1) * norm
    private val a2 = (1 - sqrt(2.0) * k + k * k) * norm
    private var s1 = 0.0
    private var s2 = 0.0
    var value = 0.0
        private set

    fun rest(at: Double) {
        value = at
        s2 = (b0 - a2) * at
        s1 = (2 * b0 - a1) * at + s2
    }

    fun step(input: Double) {
        value = b0 * input + s1
        s1 = 2 * b0 * input - a1 * value + s2
        s2 = b0 * input - a2 * value
    }
}

/** What the detector made of a recording: how often it raised the alarm, and how long it kept the phone awake. */
internal class Heard(val alarms: Int, val awakeSec: Double)

/** Plays a recording to a detector the way Android does: readings in batches, positions a little late. */
internal fun Recording.play(level: Sensitivity, batchSec: Double = 2.0, fixLateSec: Double = 0.2): Heard {
    val detector = CrashDetector(level, range)
    var alarms = 0
    var awakeSince: Double? = null
    var awake = 0.0
    fun hear(now: Double, what: List<CrashDetector.Do>) = what.forEach {
        if (it is CrashDetector.Do.Crash) alarms++
        if (it is CrashDetector.Do.StayAwake) {
            awakeSince = awakeSince ?: now
        } else {
            awake = maxOf(awake, now - (awakeSince ?: now))
            awakeSince = null
        }
    }
    fun batchOf(sample: Int) = (at[sample] / 1e9).let { if (batchSec == 0.0) it else ceil(it / batchSec) * batchSec }
    var sample = 0
    var fix = 0
    while (sample < at.size || fix < fixes.size) {
        val readingComes = if (sample < at.size) batchOf(sample) else Double.MAX_VALUE
        val fixComes = if (fix < fixes.size) fixes[fix].at / 1000.0 + fixLateSec else Double.MAX_VALUE
        if (fixComes < readingComes) {
            hear(fixComes, detector.onFix(fixes[fix++]))
        } else {
            val i = sample++
            hear(readingComes, detector.onSample(at[i], x[i], y[i], z[i]))
        }
    }
    return Heard(alarms, awake)
}
