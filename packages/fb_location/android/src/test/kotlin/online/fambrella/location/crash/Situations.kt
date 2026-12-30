package online.fambrella.location.crash

import online.fambrella.location.crash.Situation.Kind.Crash
import online.fambrella.location.crash.Situation.Kind.Ordinary
import online.fambrella.location.crash.Situation.Kind.Unsure

/** Something that happens on the road, at home or in a theme park. Every seed makes another one of its kind. */
internal class Situation(val name: String, val kind: Kind, val ride: (seed: Int) -> Ride) {
    enum class Kind {
        /** Must never raise the alarm. */
        Ordinary,

        /** Has to be found. */
        Crash,

        /** Looks to a phone like its opposite, or like nothing. What comes out is written down and not demanded. */
        Unsure,
    }

    override fun toString() = name
}

private typealias Range = ClosedFloatingPointRange<Double>

private fun Ride.any(range: Range) = random.between(range.start, range.endInclusive)

/** Drives until the detector takes it for a ride. The watch begins when the phone moves at 25 km/h. */
private fun Ride.lead(kmh: Double) = apply {
    jump(25.0)
    go(6.0, kmh)
    go(1000 / (kmh / 3.6))
    listensFrom = now - 12
}

/**
 * Something happens to the phone at the worst moment: while the car slows down for a red light, so that it stands soon
 * after it, as it would after a crash.
 */
private fun beforeRedLight(seed: Int, phone: Phone = Phone(), what: Ride.() -> Jolt) = Ride(seed, phone).apply {
    lead(any(45.0..70.0))
    val braking = any(0.2..0.4)
    jolt(what(), late = any(0.0..1.0 + kmh / 3.6 / (braking * 9.8)))
    go(2.0).brake(braking).go(60.0)
}

/** Something happens to the phone a moment after the car has been parked. The satellites may be late, too. */
private fun afterParking(seed: Int, what: Ride.() -> Jolt) =
    Ride(seed, Phone(lagSec = listOf(0.0, 0.5, 2.0)[seed % 3])).apply {
        lead(any(40.0..60.0)).brake(any(0.3..0.5)).go(any(1.0..4.0))
        jolt(what())
        go(60.0)
    }

private val coarse = Phone(rangeG = 4.0)
private val uneven = Phone(jitter = 0.2, holes = true)

/** From the lap or the dashboard onto one of these. */
private fun Ride.dropped(onto: List<Ground> = Ground.entries) =
    fall(random, any(0.3..0.8), onto[random.nextInt(onto.size)])

private val falls = listOf(
    Situation("dropped on the floor of the car", Ordinary) { s -> beforeRedLight(s) { dropped(listOf(Ground.Floor)) } },
    Situation("dropped on the mat", Ordinary) { s -> beforeRedLight(s) { dropped(listOf(Ground.Mat)) } },
    Situation("dropped on the seat", Ordinary) { s ->
        beforeRedLight(s) { fall(random, any(0.1..0.8), Ground.Cushion) }
    },
    Situation("thrown on the seat", Ordinary) { s ->
        beforeRedLight(s) {
            push(0.5..1.5, 0.1..0.2) + fall(random, any(0.2..0.8), Ground.Cushion, spin = any(0.0..8.0))
        }
    },
    Situation("dropped, sensor up to 4 g", Ordinary) { s -> beforeRedLight(s, coarse) { dropped() } },
    Situation("dropped, uneven readings", Ordinary) { s -> beforeRedLight(s, uneven) { dropped() } },
    Situation("dropped while getting out", Ordinary) { s ->
        afterParking(s) { dropped(listOf(Ground.Floor, Ground.Mat)) }
    },
    Situation("dropped in a tunnel, drives on", Ordinary) { s ->
        Ride(s).apply {
            lead(any(50.0..80.0))
            shadow(now, 70.0)
            go(any(2.0..50.0))
            jolt(dropped())
            go(90.0)
        }
    },
)

/** Somebody takes hold of the phone. */
private fun Ride.push(g: Range, seconds: Range) = Jolt.firm(Vec.any(random), wave(any(g), any(seconds)))

private fun Ride.shaken() = Jolt.firm(Vec.any(random), shake(any(2.0..6.0), any(3.0..6.0), 4.0))

private val hands = listOf(
    Situation("quick hand", Ordinary) { s -> beforeRedLight(s) { push(1.0..2.5, 0.1..0.25) } },
    Situation("quick hand, sensor up to 4 g", Ordinary) { s ->
        beforeRedLight(s, coarse) { push(1.0..2.5, 0.1..0.25) }
    },
    Situation("pressed into the holder", Ordinary) { s ->
        beforeRedLight(s) { Jolt.firm(Vec.any(random), bell(any(2.0..5.0), any(10.0..50.0), 1)) }
    },
    Situation("shaken by a child", Ordinary) { s -> beforeRedLight(s) { shaken() } },
    Situation("shaken by a child, sensor up to 4 g", Ordinary) { s -> beforeRedLight(s, coarse) { shaken() } },
    Situation("walking and running", Ordinary) { s ->
        Ride(s).apply {
            val speed = any(4.0..16.0)
            go(5.0, speed)
            repeat(100) {
                jolt(Jolt.firm(up, wave(any(0.1..0.3) * speed, any(0.08..0.15))))
                go(0.4)
            }
            go(60.0, 0.0)
        }
    },
    Situation("thrown on the sofa at home", Ordinary) { s ->
        Ride(s).apply {
            go(20.0)
            jolt(fall(random, any(0.3..1.2), Ground.Cushion))
            go(60.0)
        }
    },
)

private fun Ride.hump() = any(0.4..1.75).let { g ->
    Jolt.firm(up, wave(g, 0.1)) + Jolt.nothing(0.1) + Jolt.firm(up, wave(g, 0.1))
}

private fun Ride.wheel() = Jolt.firm((up + ahead * -0.5).unit, wave(any(3.0..8.0), any(0.01..0.025)))

/** Thrown about from below again and again for half a minute, and then it stops. */
private fun slammed(seed: Int, kmh: Range, g: Range, seconds: Range, pause: Range) = Ride(seed).apply {
    lead(any(kmh))
    val end = now + 30
    while (now < end) {
        jolt(Jolt.firm((up + Vec.any(random) * 0.3).unit, wave(any(g), any(seconds))))
        go(any(pause))
    }
    brake(any(0.15..0.35)).go(60.0)
}

private val roads = listOf(
    Situation("pothole", Ordinary) { s ->
        beforeRedLight(s) {
            val g = any(0.6..3.0)
            Jolt.firm(up, wave(-g / 2, any(0.02..0.05)) + wave(g, any(0.02..0.05)))
        }
    },
    Situation("speed hump", Ordinary) { s -> beforeRedLight(s) { hump() } },
    Situation("speed hump, sensor up to 4 g", Ordinary) { s -> beforeRedLight(s, coarse) { hump() } },
    Situation("kerb", Ordinary) { s ->
        beforeRedLight(s) { Jolt.firm((up + aside * 0.5).unit, wave(any(0.5..2.5), any(0.03..0.08))) }
    },
    Situation("cobblestones", Ordinary) { s ->
        beforeRedLight(s) {
            List(40) { push(1.0..6.0, 0.005..0.02) + Jolt.nothing(0.1) }.reduce(Jolt::plus)
        }
    },
    Situation("rough track", Ordinary) { s ->
        slammed(s, 30.0..60.0, g = 1.0..4.0, seconds = 0.03..0.12, pause = 0.3..1.5)
    },
    Situation("bicycle over a kerb", Ordinary) { s ->
        Ride(s).apply {
            lead(any(24.0..35.0))
            jolt(wheel() + Jolt.nothing(any(0.1..0.2)) + wheel())
            go(any(0.5..3.0)).brake(any(0.2..0.5)).go(60.0)
        }
    },
    Situation("rattling handlebar", Ordinary) { s ->
        beforeRedLight(s, if (s % 2 == 0) coarse else Phone()) {
            Jolt.firm((up + ahead).unit, shake(any(2.0..7.0), any(25.0..60.0), 3.0))
        }
    },
    Situation("emergency stop", Ordinary) { s ->
        Ride(s).apply { lead(any(50.0..110.0)).brake(any(0.79..1.08)).go(60.0) }
    },
    Situation("standing at a red light", Ordinary) { s ->
        Ride(s).apply { lead(any(40.0..70.0)).brake(any(0.15..0.4)).go(90.0) }
    },
    Situation("door slammed after parking", Ordinary) { s -> afterParking(s) { push(1.0..7.0, 0.005..0.03) } },
    Situation("door slammed, phone in its pocket", Ordinary) { s ->
        afterParking(s) { Jolt.firm(aside, bell(any(3.0..7.0), any(8.0..25.0), 1)) }
    },
    Situation("light collision, drives on", Ordinary) { s ->
        Ride(s).apply {
            lead(any(45.0..70.0))
            jolt(feel(random, Place.entries[random.nextInt(2)], bell(any(10.0..20.0), 120.0, 1), aside))
            go(3.0, any(15.0..30.0))
            go(6.0)
            go(90.0, 60.0)
        }
    },
)

private fun publicTransport(seed: Int, kmh: Range, braking: Range, jerk: Double) = Ride(seed).apply {
    lead(any(kmh))
    jolt(Jolt.firm(aside, wave(jerk, any(0.2..1.0))))
    go(2.0).brake(any(braking)).go(90.0)
}

/** Waves of 2 to 4.5 g on a track that ends where it began, and hard brakes at the end. */
private fun coaster(seed: Int, phone: Phone = Phone(), isLong: Boolean = false) = Ride(seed, phone).apply {
    if (!isLong) circle = any(700.0..1300.0)
    jump(25.0)
    go(30.0, 10.0)
    val end = now + if (isLong) 60 else 25
    while (now < end) {
        val seconds = any(0.3..1.2)
        jolt(Jolt.firm((up + aside * any(-0.5..0.5)).unit, wave(any(2.0..4.5), seconds)))
        go(seconds + 0.2, any(40.0..100.0))
    }
    go(1.0, 65.0).brake(any(0.8..1.5)).go(60.0)
}

private val others = listOf(
    Situation("train", Ordinary) { s -> publicTransport(s, 100.0..200.0, 0.05..0.12, 0.25) },
    Situation("tram", Ordinary) { s -> publicTransport(s, 35.0..60.0, 0.1..0.31, 0.31) },
    Situation("bus brakes hard", Ordinary) { s -> publicTransport(s, 35.0..70.0, 0.6..0.9, 0.9) },
    Situation("jumps off the bus", Ordinary) { s ->
        Ride(s).apply {
            lead(any(40.0..60.0)).brake(any(0.15..0.3)).go(any(1.0..3.0))
            jolt(Jolt.firm(up, bell(any(5.0..10.0), any(60.0..150.0), 1)))
            go(3.0, 5.0, shake = 2.0)
            go(60.0, 0.0, shake = 0.5)
        }
    },
    Situation("ferry", Ordinary) { s ->
        Ride(s).apply {
            lead(any(26.0..60.0))
            jolt(Jolt.firm(aside, wave(0.35, 3.0)))
            brake(0.05, 5.0)
            jolt(Jolt.firm(ahead, wave(any(0.3..1.5), any(0.1..0.4))))
            go(60.0, 0.0)
        }
    },
    Situation("lift after the drive home", Ordinary) { s ->
        Ride(s).apply {
            lead(50.0).brake(0.2).go(40.0, shake = 1.0)
            jolt(Jolt.firm(up, wave(2.7, any(0.02..0.04))))
            go(60.0)
        }
    },
    Situation("roller coaster", Ordinary) { s -> coaster(s) },
    Situation("roller coaster, sensor up to 4 g", Ordinary) { s -> coaster(s, coarse) },
    Situation("go-kart into the tyres", Ordinary) { s ->
        Ride(s).apply {
            circle = any(250.0..900.0)
            jump(25.0)
            go(5.0, 55.0)
            go(any(30.0..200.0))
            jolt(Jolt.firm(ahead * -1.0, bell(any(8.0..35.0), any(80.0..160.0), 1)))
            jump(any(0.0..15.0))
            go(2.0, 0.0)
            go(60.0)
        }
    },
)

/** Ten minutes in which one thing follows the other. */
private fun Ride.everything() = apply {
    val quickHand = { push(1.0..2.5, 0.1..0.25) }
    val knock = { push(1.0..6.0, 0.005..0.02) }
    val happens = listOf({ dropped() }, { hump() }, { shaken() }, quickHand, knock)
    lead(50.0)
    repeat(15) {
        jolt(happens[random.nextInt(happens.size)](), late = any(0.0..3.0))
        go(any(2.0..8.0))
        when (random.nextInt(3)) {
            0 -> brake(any(0.2..0.4)).go(any(5.0..40.0))
            1 -> brake(any(0.8..1.08)).go(any(5.0..40.0))
        }
        go(8.0, any(40.0..90.0))
        go(any(4.0..15.0))
    }
}

private val drives = listOf(
    Situation("ten minutes of all of it", Ordinary) { s -> Ride(s).everything() },
    Situation("ten minutes of all of it, then a wall", Crash) { s ->
        Ride(s).everything().apply {
            jolt(feel(random, Place.entries[random.nextInt(2)], bell(any(48.0..62.0), 120.0, 1), ahead * -1.0))
            jump(0.0)
            go(60.0)
        }
    },
)

private enum class Side { Front, Left, Rear }

/** A crash at [kmh] in which the car changes its speed by [dv] within [ms]. */
private class Hit(val side: Side, val kmh: Range, val dv: Range, val ms: Range)

private val wall = Hit(Side.Front, 48.0..60.0, 48.0..62.0, 110.0..130.0)
private val offset = Hit(Side.Front, 60.0..95.0, 60.0..99.0, 110.0..150.0)
private val carAhead = Hit(Side.Front, 45.0..70.0, 25.0..40.0, 100.0..140.0)
private val inTheSide = Hit(Side.Left, 35.0..60.0, 24.0..40.0, 65.0..74.0)
private val fromBehind = Hit(Side.Rear, 35.0..60.0, 20.0..30.0, 88.0..120.0)
private val slight = Hit(Side.Front, 35.0..50.0, 13.0..17.0, 120.0..160.0)
private val tiny = Hit(Side.Front, 35.0..50.0, 7.0..12.0, 100.0..150.0)

/** Without a [place] the phone is fixed or in a pocket. No satellites for [gap] seconds from the impact on. */
private fun crash(seed: Int, hit: Hit, place: Place? = null, phone: Phone = Phone(), gap: Range = 0.0..3.0) =
    Ride(seed, phone).apply {
        lead(any(hit.kmh))
        // Half of the drivers still brake.
        if (random.nextBoolean()) brake(any(0.5..0.9), kmh * any(0.75..0.95))
        val dv = any(hit.dv)
        val ms = any(hit.ms)
        val along = when (hit.side) {
            Side.Front -> ahead * -1.0
            Side.Left -> aside
            Side.Rear -> ahead
        }
        val car = if (hit.side == Side.Left) sideHit(dv, ms) else bell(dv, ms, 1 + random.nextInt(2))
        shadow(now, any(gap))
        jolt(feel(random, place ?: Place.entries[random.nextInt(2)], car, (along + Vec.any(random) * 0.3).unit))
        when (hit.side) {
            Side.Front -> jump(maxOf(0.0, kmh - dv))
            Side.Left -> jump(kmh * 0.8)
            Side.Rear -> jump(kmh + dv)
        }
        brake(any(0.3..0.7))
        // Nobody moves, or somebody does.
        go(80.0, shake = if (random.nextBoolean()) 0.03 else any(0.3..1.5))
    }

private fun tunnel(seed: Int, shake: Double) = Ride(seed).apply {
    lead(any(48.0..60.0))
    shadow(now, 300.0)
    go(any(5.0..50.0))
    jolt(feel(random, Place.entries[random.nextInt(2)], bell(any(48.0..62.0), 120.0, 1), ahead * -1.0))
    jump(0.0)
    go(90.0, shake = shake)
}

private val kinds = listOf(
    "wall at 48-60 km/h" to wall,
    "half a wall at 60-95" to offset,
    "car ahead, loses 25-40" to carAhead,
    "hit in the side, 24-40" to inTheSide,
    "hit from behind, 20-30" to fromBehind,
)

private val crashes = kinds.flatMap { (name, hit) ->
    listOf(
        Situation("$name, phone fixed", Crash) { s -> crash(s, hit, Place.Holder) },
        Situation("$name, in a pocket", Crash) { s -> crash(s, hit, Place.Pocket) },
    )
}

private val devices = listOf(
    Situation("wall, sensor up to 4 g", Crash) { s -> crash(s, wall, phone = coarse) },
    Situation("wall, sensor up to 16 g", Crash) { s -> crash(s, wall, phone = Phone(rangeG = 16.0)) },
    Situation("car ahead, sensor up to 4 g", Crash) { s -> crash(s, carAhead, phone = coarse) },
    Situation("wall, 50 readings a second", Crash) { s -> crash(s, wall, phone = Phone(hz = 50.0)) },
    Situation("car ahead, 50 readings a second", Crash) { s -> crash(s, carAhead, phone = Phone(hz = 50.0)) },
    Situation("wall, uneven readings", Crash) { s -> crash(s, wall, phone = uneven) },
    Situation("wall, speed two seconds late", Crash) { s -> crash(s, wall, phone = Phone(lagSec = 2.0)) },
    Situation("wall, a position every 3 s", Crash) { s -> crash(s, wall, phone = Phone(fixEverySec = 3.0)) },
    Situation("wall, a position every 10 s", Crash) { s -> crash(s, wall, phone = Phone(fixEverySec = 10.0)) },
    Situation("wall, no satellites for 5-9 s", Crash) { s -> crash(s, wall, gap = 5.0..9.0) },
    Situation("wall, no satellites ever after", Crash) { s -> tunnel(s, shake = 0.05) },
)

private val unsure = kinds.map { (name, hit) ->
    Situation("$name, phone loose", Unsure) { s -> crash(s, hit, Place.Loose) }
} + listOf(
    Situation("slight collision, 13-17 km/h", Unsure) { s -> crash(s, slight) },
    Situation("tiny collision, 7-12 km/h", Unsure) { s -> crash(s, tiny) },
    Situation("no satellites after it, somebody moves", Unsure) { s -> tunnel(s, shake = 0.8) },
    Situation("rolls over without a hard impact", Unsure) { s ->
        Ride(s).apply {
            lead(any(60.0..100.0))
            repeat(3 + random.nextInt(4)) {
                val seconds = any(0.25..1.0)
                jolt(Jolt.firm(Vec.any(random), wave(any(0.7..3.0), seconds)))
                go(seconds + 0.1, kmh * 0.7)
            }
            brake(0.5).go(80.0)
        }
    },
    Situation("hit from behind while standing", Unsure) { s ->
        Ride(s).apply {
            lead(50.0).brake(0.3).go(any(5.0..30.0))
            jolt(feel(random, Place.Holder, bell(any(20.0..30.0), any(88.0..120.0), 1), ahead))
            jump(20.0)
            brake(0.5).go(80.0)
        }
    },
    Situation("emergency stop, hits something soft", Unsure) { s ->
        Ride(s).apply {
            lead(any(50.0..100.0))
            val braking = any(0.79..1.08)
            val hit = Jolt.firm(ahead * -1.0, bell(any(6.0..14.0), any(20.0..60.0), 1))
            jolt(hit, late = any(0.5..kmh / 3.6 / (braking * 9.8)))
            brake(braking).go(60.0)
        }
    },
    Situation("thrown on the seat with a fast spin", Unsure) { s ->
        beforeRedLight(s) { fall(random, any(0.3..0.8), Ground.Cushion, spin = any(8.0..16.0)) }
    },
    Situation("motorboat on waves", Unsure) { s ->
        slammed(s, 30.0..55.0, g = 2.0..6.0, seconds = 0.06..0.14, pause = 0.8..2.5)
    },
    Situation("roller coaster of more than 500 m", Unsure) { s -> coaster(s, isLong = true) },
    Situation("falls while skiing", Unsure) { s ->
        Ride(s).apply {
            lead(any(35.0..60.0))
            jolt(feel(random, Place.Pocket, bell(any(12.0..35.0), any(80.0..250.0), 1), Vec.any(random)))
            jump(kmh * 0.5)
            go(any(2.0..5.0), 0.0)
            go(80.0, shake = 0.5)
        }
    },
)

internal val situations = falls + hands + roads + others + drives + crashes + devices + unsure
