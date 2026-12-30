package online.fambrella.location

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import online.fambrella.location.Movement.Do

class MovementTest {
    private val home = Day.HOME

    private fun Phone.leavesAt(after: Int) = notes("moves").first { it >= after }
    private fun Phone.restsAt(after: Int) = notes("rests").first { it >= after }
    private fun Do.Keep.metresTo(spot: Spot) = Geo.metres(fix.spot, spot)

    // ------------------------------------------------------------------ at rest

    @Test
    fun `a night at home asks for nothing and says every quarter of an hour that it is there`() {
        val phone = Phone(Day().rests(8 * 60.0)).start().live()
        val told = phone.pointsBetween(600, 8 * 3600)
        assertTrue(told.size in 26..33, "${told.size}")
        assertTrue(told.all { it.motion == Motion.Still && it.source == Source.Still && it.metresTo(home) < 50 })
        assertTrue(told.zipWithNext().all { (a, b) -> b.fix.at - a.fix.at <= 18 * 60_000 })
        assertTrue(phone.satelliteSeconds < 30, "${phone.satelliteSeconds} s")
        assertEquals(Effort.Free, phone.movement.ask.effort)
    }

    @Test
    fun `walking about at home is no journey, with Wi-Fi or without`() {
        for (wifi in listOf(7L, null)) for (seed in 1L..20) {
            val day = Day().rests(20.0, wifi = wifi).potters(180.0, wifi = wifi).rests(20.0, wifi = wifi)
            val phone = Phone(day, Receiver(seed)).start().live()
            assertEquals(emptyList(), phone.notes("moves"), "Wi-Fi $wifi, $seed")
            val perHour = phone.networkFixes / 3.0
            assertTrue(perHour < if (wifi == null) 60 else 14, "Wi-Fi $wifi: $perHour an hour")
            assertTrue(phone.satelliteSeconds < 60, "Wi-Fi $wifi: ${phone.satelliteSeconds} s")
        }
    }

    // ------------------------------------------------------------------ on the way

    @Test
    fun `a walk to the baker`() {
        for (seed in 1L..20) {
            val day = Day().rests(30.0)
            val left = day.now
            day.walks(700, 60.0)
            val there = day.now
            val baker = day.here
            day.rests(12.0, Sky.House).walks(700, 240.0).rests(20.0)
            val phone = Phone(day, Receiver(seed)).start().live()
            val noticed = phone.leavesAt(left)
            assertTrue(noticed - left < 150, "$seed: noticed after ${noticed - left} s")
            val way = phone.pointsBetween(noticed, there)
            assertTrue(way.drop(1).all { it.motion == Motion.Walking }, "$seed: ${way.map { it.motion }}")
            assertTrue(way.zipWithNext().all { (a, b) -> a.fix to b.fix < 130 }, "$seed")
            assertTrue(phone.restsAt(there) - there < 6 * 60, "$seed: rests after ${phone.restsAt(there) - there} s")
            val stood = phone.points.first { it.fix.at >= phone.at(there) && it.motion == Motion.Still }
            assertTrue(stood.fix.at - phone.at(there) < 140_000, "$seed: ${stood.fix.at - phone.at(there)} ms")
            assertTrue(stood.metresTo(baker) < 60, "$seed")
            assertTrue(phone.points.last().metresTo(home) < 60, "$seed")
        }
    }

    @Test
    fun `a car trip is noticed within a minute and a half`() {
        for (seed in 1L..20) {
            val day = Day().rests(30.0).walks(40, 0.0)
            val left = day.now
            day.drives(9000, 90.0)
            val there = day.now
            day.walks(50, 0.0).rests(15.0)
            val phone = Phone(day, Receiver(seed)).start().live()
            val noticed = phone.leavesAt(left - 60)
            assertTrue(noticed - left < 90, "$seed: noticed after ${noticed - left} s")
            val riding = phone.pointsBetween(noticed + 30, there).filter { it.motion != Motion.Still }
            assertTrue(riding.all { it.motion == Motion.Vehicle }, "$seed: ${riding.map { it.motion }}")
            assertEquals(1, phone.notes("moves").size, "$seed: a red light is no arrival")
            assertTrue(phone.restsAt(there) - there < 9 * 60, "$seed: rests after ${phone.restsAt(there) - there} s")
        }
    }

    @Test
    fun `somebody waits for the bus and rides it`() {
        for (seed in 1L..10) {
            val day = Day().rests(20.0).walks(250, 10.0)
            val stop = day.now
            day.waits(170)
            val rides = day.now
            repeat(9) { day.goes(420, 80.0 + 10 * (it % 3), 11.0, Sky.Street).waits(25, Sky.Street) }
            val off = day.now
            day.walks(180, 0.0, sky = Sky.Street).rests(15.0)
            val phone = Phone(day, Receiver(seed)).start().live()
            assertEquals(1, phone.notes("moves").size, "$seed")
            assertTrue(phone.pointsBetween(stop + 60, rides).any { it.motion == Motion.Still }, "$seed: waits")
            val riding = phone.pointsBetween(rides + 40, off).map { it.motion }
            assertTrue(riding.all { it == Motion.Vehicle }, "$seed: $riding")
        }
    }

    @Test
    fun `a traffic jam is part of the drive, and the crash detector stays on`() {
        val day = Day().rests(20.0).drives(4000, 90.0)
        val jam = day.now
        repeat(8) { day.goes(25, 90.0, 2.0).waits(50) }
        val free = day.now
        day.drives(4000, 90.0).rests(15.0)
        val phone = Phone(day).start()
        phone.want(0, Pace(crash = true))
        phone.live(until = jam - 60)
        for (second in jam - 60 until free + 60) {
            phone.live(second, second + 1)
            assertTrue(phone.movement.isDriving, "after ${second - jam} s in the jam")
        }
        phone.live(free + 60)
        assertEquals(1, phone.notes("moves").size)
        assertTrue(phone.movement.rest?.isSure == true)
    }

    @Test
    fun `the crash detector knows the drive from its first metres`() {
        for (seed in 1L..20) {
            val day = Day().rests(30.0)
            val left = day.now
            day.drives(5000, 90.0, everyM = 2000)
            val phone = Phone(day, Receiver(seed)).start()
            phone.want(0, Pace(crash = true))
            var second = 0
            while (!phone.movement.isDriving) phone.live(second, ++second)
            assertTrue(second - left < 75, "$seed: ${second - left} s")
            assertTrue(phone.movement.ask.everyMs <= 3_000)
            // It wants a stretch of road at a speed that only a vehicle has.
            val known = phone.movement.lately.filter { (it.trueSpeed ?: 0f) > 3 }
            assertTrue(known.isNotEmpty(), "$seed")
        }
    }

    @Test
    fun `a ferry is a vehicle`() {
        val day = Day().rests(20.0).walks(300, 90.0).waits(200)
        val out = day.now
        day.goes(12_000, 150.0, 9.5)
        val pier = day.now
        day.waits(90).walks(300, 90.0).rests(15.0)
        val phone = Phone(day).start().live()
        assertEquals(1, phone.notes("moves").size)
        assertTrue(phone.pointsBetween(out + 60, pier).all { it.motion == Motion.Vehicle })
    }

    @Test
    fun `an underground train is lost and found again, without a made-up place in between`() {
        val day = Day().rests(20.0).walks(300, 90.0)
        val down = day.now
        day.goes(9000, 120.0, 13.0, Sky.None)
        val up = day.now
        day.walks(200, 90.0).rests(15.0)
        val phone = Phone(day).start().live()
        assertEquals(1, phone.notes("no position any more").size)
        assertEquals(emptyList(), phone.pointsBetween(down + 5, up))
        val found = phone.leavesAt(up)
        assertTrue(found - up < 120, "found after ${found - up} s")
        // While it is below the ground the satellites are not asked on and on.
        assertTrue(phone.satelliteSeconds < 3000, "${phone.satelliteSeconds}")
    }

    @Test
    fun `a day in a tower with lifts is a day at one place`() {
        val day = Day().rests(20.0)
        repeat(8) { day.potters(3.0, Sky.Cellar).goes(1, 0.0, 0.5, Sky.Cellar).rests(25.0, Sky.Cellar) }
        val phone = Phone(day).start().live()
        assertEquals(emptyList(), phone.notes("moves"))
    }

    @Test
    fun `a flight ends in another country and leaves nothing on the way`() {
        val airport = Geo.beside(home, 30_000.0, 25_000.0)
        val day = Day(airport).rests(40.0).walks(400, 90.0)
        val off = day.now
        val far = Day(Geo.beside(airport, -1_400_000.0, 900_000.0))
        // Nobody measures in the air, and it lands elsewhere.
        day.rests(150.0, Sky.None)
        val down = day.now
        far.rests(5.0).walks(500, 200.0).rests(20.0)
        day.moments += far.moments
        val phone = Phone(day).start().live()
        assertEquals(emptyList(), phone.pointsBetween(off + 60, down))
        val found = phone.points.first { it.fix.at >= phone.at(down) }
        assertTrue(found.fix.at - phone.at(down) < 9 * 60_000, "${(found.fix.at - phone.at(down)) / 1000} s")
        assertTrue(Geo.metres(found.fix.spot, far.moments.first().spot) < 700)
        assertTrue(phone.movement.rest?.isSure == true)
    }

    // ------------------------------------------------------------------ what goes wrong

    @Test
    fun `a router that has moved to another town takes nobody along`() {
        for (hasSatellites in listOf(true, false)) {
            val sky = if (hasSatellites) Sky.House else Sky.Cellar
            val day = Day().rests(10.0)
            val lies = day.now
            day.rests(30.0, sky).potters(12.0, sky).rests(60.0, sky).potters(5.0, sky).rests(60.0, sky)
            val receiver = Receiver()
            val phone = Phone(day, receiver).start().live(until = lies)
            receiver.lie = Geo.beside(home, 300_000.0, 200_000.0)
            phone.live(lies)
            assertEquals(emptyList(), phone.notes("moves"), "satellites: $hasSatellites")
            assertTrue(phone.points.all { it.metresTo(home) < 100 })
        }
    }

    @Test
    fun `Wi-Fi that sees the house at the end of the street costs the satellites only once`() {
        val receiver = Receiver().apply { wifiOffM = 85.0 }
        val day = Day().goes(60, 0.0, 1.0).rests(20.0)
        repeat(12) { day.potters(4.0).rests(16.0) }
        val phone = Phone(day, receiver).start().live()
        val before = phone.satelliteSeconds
        assertEquals(1, phone.notes("moves").size + 1, "it never leaves")
        assertTrue(before < 240, "$before s of satellites")
    }

    @Test
    fun `without internet the quarters of an hour are told later`() {
        val day = Day().rests(10 * 60.0)
        val phone = Phone(day).start().live(until = 3600)
        phone.isOnline = false
        phone.live(3600, 8 * 3600)
        val before = phone.points.size
        phone.isOnline = true
        phone.live(8 * 3600, 8 * 3600 + 400)
        assertTrue(phone.points.size - before in 27..30, "${phone.points.size - before}")
        assertTrue(phone.points.zipWithNext().all { (a, b) -> b.fix.at - a.fix.at in 1..23 * 60_000 })
    }

    @Test
    fun `after a restart it looks once and claims nothing about the time before`() {
        val day = Day().rests(60.0)
        val known = Rest(Fix(-3_600_000, home, 12f), -7_200_000, isSure = true, wifi = 5)
        val phone = Phone(day).start(known, second = 1200).live(1200)
        assertEquals(emptyList(), phone.notes("moves"))
        assertTrue(phone.points.first().fix.at >= phone.at(1200))
        assertTrue(phone.points.first().fix.at < phone.at(1210), "it says at once that it is there again")
        assertTrue(phone.satelliteSeconds < 10)
    }

    @Test
    fun `carried away while it was switched off`() {
        val day = Day(Geo.beside(home, 5000.0, 0.0)).rests(30.0)
        val phone = Phone(day).start(Rest(Fix(0, home, 12f), 0, isSure = true)).live()
        assertTrue(phone.points.none { it.metresTo(home) < 4000 })
        assertTrue(phone.movement.rest?.isSure == true)
    }

    @Test
    fun `a phone without a position tries again now and then`() {
        val day = Day().rests(120.0, Sky.None).rests(30.0)
        val phone = Phone(day).start().live(until = 7200)
        assertEquals(emptyList(), phone.points)
        assertTrue(phone.satelliteSeconds < 150, "${phone.satelliteSeconds}")
        phone.live(7200)
        assertTrue(phone.points.first().metresTo(home) < 60)
    }

    @Test
    fun `without a sensor and without Google it still notices, a little later`() {
        val day = Day().rests(60.0)
        val left = day.now + 100
        day.waits(100, Sky.House).drives(12_000, 90.0).rests(20.0)
        val phone = Phone(day, hasSensor = false, hasFence = false).start()
        phone.want(0, Pace(hasSensor = false, hasFences = false))
        phone.live()
        assertTrue(phone.leavesAt(left) - left < Phone.PING_S + 45, "${phone.leavesAt(left) - left} s")
        assertTrue(phone.movement.rest?.isSure == true)
    }

    @Test
    fun `where Wi-Fi and masts say nothing the satellites help, but not all the time`() {
        for (hasSensor in listOf(true, false)) {
            val day = Day().rests(180.0)
            val left = day.now
            day.drives(20_000, 90.0).rests(20.0)
            val phone = Phone(day, hasSensor = hasSensor, hasFence = false, hasNetwork = false).start()
            phone.want(0, Pace(hasSensor = hasSensor, hasFences = false))
            phone.live(until = left)
            assertTrue(phone.satelliteSeconds < 240, "sensor $hasSensor: ${phone.satelliteSeconds} s in three hours")
            phone.live(from = left)
            val late = phone.leavesAt(left) - left
            assertTrue(late < if (hasSensor) 90 else 20 * 60, "sensor $hasSensor: noticed after $late s")
        }
    }

    @Test
    fun `a lost Wi-Fi is a sign, also right after the arrival`() {
        // Here it is the only one: no sensor, and nobody knows where Wi-Fi networks and masts are.
        val day = Day().rests(10.0, wifi = 4)
        val left = day.now
        day.walks(700, 60.0).rests(3.0, wifi = 5)
        val leftAgain = day.now
        day.walks(900, 60.0).rests(5.0)
        val phone = Phone(day, hasSensor = false, hasFence = false, hasNetwork = false).start()
        phone.want(0, Pace(hasSensor = false, hasFences = false))
        phone.live()
        assertTrue(phone.leavesAt(left) - left <= 40, "${phone.leavesAt(left) - left} s")
        val settled = phone.notes("rests").last { it < leftAgain }
        assertTrue(leftAgain - settled < 120, "it has just settled, ${leftAgain - settled} s before")
        // With the next ping, at the latest.
        assertTrue(phone.leavesAt(leftAgain) - leftAgain <= Phone.PING_S + 40, "${phone.leavesAt(leftAgain) - leftAgain} s")
    }

    @Test
    fun `whoever works below the ground all day keeps the battery`() {
        for (before in listOf(0.0, 30.0)) {
            val day = Day().rests(before).potters(480.0, Sky.None)
            val phone = Phone(day).start().live()
            val perHour = phone.satelliteSeconds / 8
            assertTrue(perHour < 200, "after $before minutes above it: satellites $perHour s an hour")
            assertTrue(phone.requests / 8 < 60, "after $before minutes above it: ${phone.requests / 8} requests an hour")
            assertEquals(emptyList(), phone.notes("moves"))
        }
    }

    @Test
    fun `a timer that comes late does no harm`() {
        val day = Day().rests(20.0).walks(500, 0.0).rests(30.0)
        val phone = Phone(day).start().live(until = 1400)
        // The processor slept for ten minutes. Nothing was measured, nobody called.
        val now = phone.at(2000)
        phone.hear(2000, phone.movement.onTime(now))
        assertTrue(phone.movement.wake.let { it == null || it > now })
        assertEquals(false, phone.movement.isMoving)
        assertEquals(false, phone.movement.rest?.isSure)
    }

    @Test
    fun `whoever walks on after a short stop does not rest`() {
        for ((stopSec, wifi) in listOf(110 to 5L, 225 to null)) for (seed in 1L..20) {
            val day = Day().rests(20.0).walks(600, 0.0).waits(stopSec, wifi = wifi)
            val goesOn = day.now
            day.goes(60, 0.0, 1.35, wifi = wifi).walks(900, 0.0)
            val phone = Phone(day, Receiver(seed)).start().live()
            assertEquals(emptyList(), phone.notes("rests").filter { it > 1300 }, "a stop of $stopSec s, phone $seed")
            assertTrue(phone.pointsBetween(goesOn + 5, day.now).none { it.motion == Motion.Still })
        }
    }

    @Test
    fun `one position in the first second does not say that it stays`() {
        val movement = Movement()
        val rest = Rest(Fix(0, home, 10f), 0, isSure = true)
        movement.onPace(0, Pace(hasSensor = false, hasFences = false))
        movement.onStart(0, rest)
        movement.onWifi(0, 1)
        for (second in 1..60L) movement.onFix(Fix(second * 1000, home, 10f, speed = 0f), second * 1000)
        // A car drives off, and a few metres on the Wi-Fi is lost. After that nobody knows where it is.
        val lost = 600_000L
        fun passTo(end: Long) {
            while (movement.wake.let { it != null && it <= end }) movement.onTime(movement.wake!!)
        }
        passTo(lost)
        assertEquals(true, movement.rest?.isSure)
        movement.onWifi(lost, null)
        movement.onFix(Fix(lost + 1000, Geo.beside(home, 0.0, 55.0), 20f), lost + 1000)
        passTo(lost + 50_000)
        assertEquals(Effort.Precise, movement.ask.effort, "the satellites have to decide")
    }

    @Test
    fun `a walk does not drag the resting place along`() {
        for (seed in 1L..20) {
            val day = Day().rests(30.0)
            val left = day.now
            day.walks(500, 0.0)
            val phone = Phone(day, Receiver(seed), hasSensor = false, hasFence = false, hasNetwork = false).start()
            // Another app shows a map, or somebody looks: there are positions although nothing tells that it leaves.
            phone.want(0, Pace(liveSec = 10, hasSensor = false, hasFences = false))
            phone.live()
            val late = phone.leavesAt(left) - left
            assertTrue(late <= 45, "phone $seed: $late s")
        }
    }

    // ------------------------------------------------------------------ somebody looks

    @Test
    fun `whoever looks at a phone at rest hears of it at once and twice a minute`() {
        val day = Day().rests(60.0)
        val phone = Phone(day).start().live(until = 1800)
        phone.want(1800, Pace(liveSec = 8))
        phone.live(1800, 2400)
        val seen = phone.pointsBetween(1800, 2400)
        assertEquals(phone.at(1800), seen.first().fix.at)
        assertTrue(seen.all { it.source == Source.Live && it.motion == Motion.Still && it.metresTo(home) < 50 })
        assertTrue(seen.zipWithNext().all { (a, b) -> b.fix.at - a.fix.at <= 31_000 }, "never quiet for a minute")
        assertTrue(phone.satelliteSeconds < 30, "${phone.satelliteSeconds}")
        phone.want(2400, Pace())
        phone.live(2400)
        assertTrue(phone.pointsBetween(2401, 3600).size in 1..2)
    }

    @Test
    fun `whoever looks sees the first steps`() {
        for (hasSensor in listOf(true, false)) for (hasNetwork in listOf(true, false)) for (seed in 1L..20) {
            val day = Day().rests(30.0).walks(300, 0.0)
            val left = 1800
            val phone = Phone(day, Receiver(seed), hasSensor, hasFence = false, hasNetwork).start().live(until = 1200)
            phone.want(1200, Pace(liveSec = 5, hasSensor = hasSensor, hasFences = false))
            phone.live(1200)
            val first = phone.pointsBetween(left, day.now).first { it.motion != Motion.Still }
            val late = (first.fix.at - phone.at(left)) / 1000
            assertTrue(late <= 45, "sensor $hasSensor, network $hasNetwork, phone $seed: $late s")
            val steps = phone.pointsBetween(left + 40, day.now)
            assertTrue(steps.zipWithNext().all { (a, b) -> b.fix.at - a.fix.at <= 12_000 }, "sensor $hasSensor: gaps")
            assertTrue(phone.points.none { it.fix.at in phone.at(1200)..<phone.at(left) && it.motion != Motion.Still })
        }
    }

    @Test
    fun `whoever looks sees that somebody has stopped`() {
        val day = Day().rests(20.0).walks(400, 0.0).waits(200).walks(400, 0.0)
        val phone = Phone(day).start().live(until = 1300)
        phone.want(1300, Pace(liveSec = 5))
        phone.live(1300)
        val sets = day.moments.indexOfFirst { it.speed > 0 }
        val stops = (sets until day.now).first { day.moments[it].speed == 0.0 }
        val stands = phone.pointsBetween(stops + 90, stops + 198)
        assertTrue(stands.size >= 15 && stands.all { it.motion == Motion.Still })
        val walks = phone.pointsBetween(stops + 210, day.now)
        assertTrue(walks.size >= 40 && walks.all { it.motion == Motion.Walking })
    }

    @Test
    fun `whoever looks at a phone on its way sees every step`() {
        val day = Day().rests(20.0).drives(9000, 90.0).rests(10.0)
        val phone = Phone(day).start().live(until = 1500)
        phone.want(1500, Pace(liveSec = 8, crash = true))
        phone.live(1500, 1800)
        val seen = phone.pointsBetween(1503, 1800)
        assertTrue(seen.size in 30..45, "${seen.size}")
        assertTrue(seen.all { it.source == Source.Live && it.motion == Motion.Vehicle })
        assertTrue(phone.said.count { it.second == Do.Send && it.first in 1503..1800 } >= seen.size)
    }

    @Test
    fun `an SOS is told every few seconds, and later more rarely when nobody moves`() {
        val day = Day().rests(10.0).potters(6.0).rests(60.0)
        val phone = Phone(day).start().live(until = 700)
        phone.want(700, Pace(sos = true, shared = false))
        phone.live(700)
        val first = phone.pointsBetween(700, 700 + 600)
        assertTrue(first.all { it.source == Source.Sos })
        assertTrue(first.zipWithNext().all { (a, b) -> b.fix.at - a.fix.at <= 10_000 })
        val later = phone.pointsBetween(700 + 1000, day.now)
        assertTrue(later.zipWithNext().all { (a, b) -> b.fix.at - a.fix.at <= 46_000 })
        assertTrue(later.size < (day.now - 1700) / 25, "${later.size}")
        assertEquals(Effort.Precise, phone.movement.ask.effort)
    }

    // ------------------------------------------------------------------ less than everything

    @Test
    fun `with crash detection alone nothing is kept, and the satellites wait for a drive`() {
        val day = Day().rests(20.0).walks(800, 0.0)
        val drives = day.now
        day.drives(6000, 90.0).rests(20.0)
        val phone = Phone(day).start()
        phone.want(0, Pace(crash = true, shared = false))
        phone.live(until = drives)
        assertTrue(phone.satelliteSeconds < 90, "${phone.satelliteSeconds} s on foot")
        phone.live(drives, drives + 150)
        assertTrue(phone.movement.isDriving)
        phone.live(drives + 150)
        assertEquals(emptyList(), phone.points)
        assertEquals(false, phone.movement.isDriving)
    }

    @Test
    fun `the approximate position is asked for once in ten minutes`() {
        val day = Day().rests(10.0).drives(20_000, 90.0).rests(20.0)
        val phone = Phone(day).start()
        phone.want(0, Pace(precise = false))
        phone.live()
        assertTrue(phone.points.all { it.motion == Motion.Unknown })
        assertTrue(phone.points.size in 3..8, "${phone.points.size}")
        assertEquals(Ask(Effort.Balanced, 600_000), phone.movement.ask)
        assertEquals(null, phone.movement.rest)
        assertEquals(0, phone.satelliteSeconds)
    }

    @Test
    fun `whoever walks about within the own Wi-Fi does not wake the phone with every step`() {
        for (seed in 1L..20) {
            val day = Day().rests(20.0, wifi = 5).potters(120.0, wifi = 5)
            val left = day.now
            val phone = Phone(day.walks(900, 60.0), Receiver(seed)).start().live()
            val wakes = phone.said.count { (second, what) -> what == Do.Stirred && second < left }
            // One begins a look every quarter of an hour, and another one falls into that look.
            assertTrue(wakes in 8..18, "the sensor has woken it $wakes times in two hours")
            assertTrue(phone.notes("moves").single() - left < 100, "it leaves at $left, noticed at ${phone.notes("moves")}")
        }
    }

    @Test
    fun `a nearly empty battery gets half as many positions`() {
        val day = Day().rests(20.0).walks(3000, 90.0)
        val full = Phone(day).start().live()
        val empty = Phone(day).start()
        empty.want(0, Pace(thrifty = true))
        empty.live()
        assertTrue(empty.points.size < full.points.size * 0.65, "${empty.points.size} instead of ${full.points.size}")
    }

    // ------------------------------------------------------------------ signs of life

    @Test
    fun `trembling is no sign of life, a walk is one`() {
        val day = Day().rests(10.0).rests(120.0, Sky.House)
        val still = Phone(day, hasSensor = false).start()
        still.want(0, Pace(sos = true))
        still.live()
        assertEquals(0, still.said.count { it.second == Do.Stirred })
        val walk = Phone(Day().rests(10.0).walks(1500, 0.0), hasSensor = false).start().live()
        assertTrue(walk.said.count { it.second == Do.Stirred } >= 3)
    }
}
