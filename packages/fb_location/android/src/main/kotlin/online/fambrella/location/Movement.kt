package online.fambrella.location

import kotlin.math.abs

/**
 * Decides whether the phone rests or moves, what to ask Android for, and which positions are worth keeping.
 *
 * At rest nothing is asked for at all: the satellites are off and no timer runs. The phone lies at its resting place
 * ([Rest]), and only a sign that it may have left makes it [look][Look]: the sensor for significant motion, the
 * geofence around the resting place, a lost Wi-Fi, or a position another app has asked for. When it has left, it is on
 * a [Trip] until it stays in one spot for some minutes.
 *
 * It knows no Android, no clock and no threads: every event brings the time with it (milliseconds that go on counting
 * while the phone sleeps), and the answer is what has to be done now. After every event the owner compares [ask] with
 * what is running, and calls [onTime] at [wake]. Being late does no harm, because every [Ask] ends by itself. Not
 * thread-safe; one owner calls it.
 */
internal class Movement {
    /** What has to be done. */
    sealed interface Do {
        /** A position worth keeping. */
        data class Keep(val fix: Fix, val motion: Motion, val source: Source) : Do

        /** Whatever waits to be sent should go now. */
        data object Send : Do

        /** The phone is carried or driven about. Whether somebody walks with it is another question, see [Gait]. */
        data object Stirred : Do

        /** A line for the diary. */
        data class Note(val text: String) : Do
    }

    private val filter = FixFilter()
    private var pace = Pace()
    private var look: Look? = null
    private var trip: Trip? = null

    /** The last one that was kept, and when the resting place was last told. */
    private var kept: Fix? = null
    private var keptAs = Motion.Unknown
    private var stillAt = 0L

    private var isWatched = false
    private var sosSince = 0L
    private var stirredAt: Fix? = null

    private var wifi: Long? = null
    private var wifiSince = 0L

    /** Wi-Fi connections that have come along on a trip: a bus, a car, the phone of somebody else. */
    private val travelling = ArrayDeque<Long>()

    /** How many looks in a row have found nothing, when the last one ended, and until when small signs do not count. */
    private var vain = 0
    private var lookedAt = NEVER
    private var calmUntil = NEVER

    /** When a look last asked the satellites, and how often in a row they had nothing to say. */
    private var searchedAt = NEVER
    private var silences = 0

    /** The resting place, or null while the phone is on its way or nothing is known. */
    var rest: Rest? = null
        private set

    /** How it moves at the moment. */
    val motion: Motion get() = trip?.motion ?: if (rest?.isSure == true) Motion.Still else Motion.Unknown

    /** True while the phone is on its way. */
    val isMoving: Boolean get() = trip != null

    /** True while the crash detector has to be on. [lately] are the last positions of the same drive. */
    val isDriving: Boolean get() = trip?.motion == Motion.Vehicle
    val lately: List<Fix> get() = trip?.lately.orEmpty()

    /** What Android should be asked for now. */
    val ask: Ask get() {
        val look = look
        val trip = trip
        val liveMs = pace.liveSec?.let { it * 1000L }
        return when {
            !pace.precise -> Ask(Effort.Balanced, ROUGH_MS)
            pace.sos -> Ask(Effort.Precise, sosMs())
            trip != null -> onTheWay(trip).let { if (liveMs == null) it else Ask(Effort.Precise, minOf(it.everyMs, liveMs)) }
            look != null && look.isStrict -> Ask(Effort.Precise, STRICT_MS, look.until)
            // Without the sensor nothing would tell soon enough that somebody walks away with it.
            liveMs != null -> if (pace.hasSensor) Ask(Effort.Balanced, CONFIRM_MS) else Ask(Effort.Precise, WATCH_MS)
            look != null -> Ask(Effort.Balanced, LOOK_MS, look.until)
            else -> Ask(Effort.Free, PASSIVE_MS)
        }
    }

    /**
     * From when on the sensor for significant motion may say something new. Whoever walks about at home within the same
     * Wi-Fi would only wake the phone with every step, and losing that Wi-Fi tells more.
     */
    val heedsMotionFrom: Long get() =
        if (look == null && !pace.isWatched && isInItsWifi) lookedAt + WIFI_TRUST_MS else NEVER

    private val isInItsWifi: Boolean get() = rest.let { it?.wifi != null && it.wifi == wifi }
    private val hasLostWifi: Boolean get() = rest.let { it?.wifi != null && it.wifi != wifi }

    /** When [onTime] should be called, or null when nothing is waited for. */
    val wake: Long? get() = listOfNotNull(
        look?.let { searchDueAt(it) ?: it.until },
        trip?.takeIf { pace.precise && !pace.sos }?.let { it.heardAt + SILENCE_MS },
        kept?.takeIf { pace.isWatched && isSurelyHere }?.let { it.at + lateMs },
    ).minOrNull()

    /** When nothing was measured for so long, whoever looks hears that the phone is still at its resting place. */
    private val lateMs: Long get() = if (pace.sos) SOS_REST_MS * 3 / 2 else LATE_MS

    private val isSurelyHere: Boolean get() = trip == null && rest?.isSure == true && look?.isCalm != false

    // ------------------------------------------------------------------ events

    /** The work begins. [before] is the resting place from before a restart, if there was one. */
    fun onStart(now: Long, before: Rest?): List<Do> = act {
        rest = before?.copy(isSure = false, wifi = null)
        stillAt = now
        if (pace.precise) beginLook(now, isStrict = before == null)
    }

    /** Something else is wanted now. */
    fun onPace(now: Long, next: Pace): List<Do> = act {
        val before = pace
        pace = next
        if (next.precise != before.precise) {
            trip = null
            look = null
            rest = null
            if (next.precise) beginLook(now, isStrict = true)
        }
        if (next.sos && !before.sos) sosSince = now
        if (next.isWatched && !isWatched && next.precise) {
            // Whoever looks sees at once where the phone is, and a moment later whether that is still right.
            confirm(now)
            if (trip == null) beginLook(now, isStrict = rest?.isSure != true)
        }
        isWatched = next.isWatched
    }

    /** Android has a position. */
    fun onFix(fix: Fix, now: Long): List<Do> = act {
        when (filter.judge(fix, roughly = !pace.precise)) {
            FixFilter.Verdict.Good -> Unit
            FixFilter.Verdict.Leap -> {
                add(Do.Note("a position nobody can have reached"))
                // The satellites know better.
                if (trip == null) beginLook(now, isStrict = true)
                return@act
            }
            else -> return@act
        }
        if (!pace.precise) return@act roughly(fix)
        val trip = trip
        if (trip != null) {
            goOn(trip, fix)
        } else {
            val rest = rest
            val isHere = rest != null && !fix.isMoving && rest.sideOf(fix).let { it == null || it == Side.Here }
            if (look == null && !isHere) {
                beginLook(fix.at, isStrict = true)
            }
            val look = look
            if (look != null) lookAt(look, fix) else if (rest?.sideOf(fix) == Side.Here) stay(rest, fix)
        }
        if (pace.sos) keep(fix, motion, Source.Sos, send = true) else if (pace.liveSec != null) showLive(fix)
    }

    /** The sensor for significant motion has fired: somebody walks or drives with the phone. */
    fun onMotion(now: Long): List<Do> = act {
        add(Do.Stirred)
        if (trip != null || !pace.precise) return@act
        // Whoever looks wants to see the first steps.
        if (pace.isWatched) return@act beginLook(now, isStrict = true)
        // Somebody who works below the ground walks about there all day.
        val maySearch = silences == 0 || now - searchedAt >= SEARCH_AGAIN_MS
        look?.let { return@act it.goOn(now, maySearch) }
        if (now < calmUntil || now < heedsMotionFrom) return@act
        beginLook(now, isStrict = rest == null && maySearch)
    }

    /** The phone has left the geofence around its resting place, as far as Google Play services can tell. */
    fun onLeftFence(now: Long): List<Do> = act {
        if (trip != null || !pace.precise) return@act
        add(Do.Note("the geofence says it has left"))
        beginLook(now, isStrict = true)
    }

    /** Connected to Wi-Fi number [id], or to none. */
    fun onWifi(now: Long, id: Long?): List<Do> = act {
        if (id == wifi) return@act
        wifi = id
        wifiSince = now
        lookAfterWifi(now)
    }

    /** The server has just been heard, so the radio is awake: the moment for everything that is not urgent. */
    fun onPing(now: Long): List<Do> = act {
        if (trip != null || !pace.precise) return@act
        val here = rest
        if (here?.isSure != true) {
            if (look == null && now - lookedAt >= pace.restSec * 1000L) beginLook(now, isStrict = false)
            return@act
        }
        if (pace.isBlind && look == null) beginLook(now, isStrict = false) else lookAfterWifi(now)
        filter.stay(here.fix.copy(at = now))
        val step = pace.restSec * 1000L
        var toldAt = maxOf(stillAt, kept?.at ?: stillAt)
        // Without internet nobody has asked for a while, but the phone knows that it was here all the time.
        while (now - toldAt >= step * 3 / 2) {
            toldAt += step
            tellRest(here, toldAt)
        }
        // Pings do not come at the exact minute.
        if (now - toldAt >= step * 9 / 10) tellRest(here, now)
    }

    /** Time has passed. Call it at [wake], or whenever the phone is awake anyway. */
    fun onTime(now: Long): List<Do> = act {
        look?.let {
            val searchAt = searchDueAt(it)
            if (searchAt != null) {
                if (now >= searchAt) it.askSatellites(now)
            } else if (now >= it.until) {
                conclude(it, it.end(), now)
            }
        }
        trip?.let { if (pace.precise && !pace.sos && now - it.heardAt >= SILENCE_MS) loseTrack(it, now) }
        val shown = kept
        if (pace.isWatched && shown != null && now - shown.at >= lateMs) confirm(now)
    }

    // ------------------------------------------------------------------ at rest

    /** Another Wi-Fi, or none, may mean that it has left. A sign that comes too early is looked at with the next ping. */
    private fun lookAfterWifi(now: Long) {
        if (rest.let { it == null || it.wifi == wifi } || wifiSince < lookedAt) return
        // Bad reception in the bedroom must not make it look all night. Where nothing else tells, every sign counts.
        val pauseMs = if (pace.isBlind) WIFI_AGAIN_MS else minOf(WIFI_AGAIN_MS * (1 + vain), WIFI_TRUST_MS)
        if (trip == null && look == null && pace.precise && now - lookedAt >= pauseMs) beginLook(now, isStrict = false)
    }

    private fun beginLook(now: Long, isStrict: Boolean) {
        val running = look
        if (running != null) {
            if (isStrict) running.askSatellites(now)
            return
        }
        val isBusy = vain > 0 && now - calmUntil < BUSY_MS
        if (!isBusy) vain = 0
        val isShort = isBusy || isInItsWifi || pace.isBlind
        // Whoever has walked about at home until now and loses its Wi-Fi may be on the way out.
        look = Look(now, isStrict, isShort, goesOn = !isShort || hasLostWifi && wifiSince >= lookedAt)
    }

    /**
     * When the satellites have to help [look] although nothing moves, because neither Wi-Fi nor masts say anything. Null
     * when they do, or when the satellites were asked not long ago.
     */
    private fun searchDueAt(look: Look): Long? = look.blindFrom?.takeIf {
        val pauseMs = if (hasLostWifi && silences == 0) WIFI_AGAIN_MS else SEARCH_AGAIN_MS shl silences.coerceAtMost(3)
        it - searchedAt >= pauseMs
    }

    private fun Steps.lookAt(look: Look, fix: Fix) {
        val place = rest
        // Android begins with the last position it had, and that one says little about now.
        if (fix.at < look.since - if (place == null) RECENT_MS else FRESH_MS) return
        if (place == null) {
            // Nothing is known yet. Where it is matters more than how it goes on.
            val answer = look.hear(fix, null)
            if (answer == Look.Answer.Left) return depart(look, fix)
            if (fix.accuracy <= GOOD_M || look.seen.size >= 4) settle(Rest(fix.atRest(), fix.at, isSure = true), fix.at)
            return
        }
        val side = place.sideOf(fix)
        val answer = look.hear(fix, side)
        // Whoever walks past does not show where the phone lies.
        if (side == Side.Here && answer != Look.Answer.Left && !fix.isMoving) stay(place, fix)
        if (answer != Look.Answer.Open) conclude(look, answer, fix.at)
    }

    private fun Steps.conclude(ended: Look, answer: Look.Answer, now: Long) {
        val place = rest
        look = null
        // One that has heard nothing, or only at its beginning, has not seen whether it is still here.
        if (ended.isInformed) lookedAt = now
        ended.strictSince?.let {
            searchedAt = it
            silences = if (ended.seen.isEmpty()) silences + 1 else 0
        }
        when (answer) {
            Look.Answer.Left -> return depart(ended, ended.seen.last())
            Look.Answer.Beside -> return settle(Rest(ended.beside, now, isSure = true), now)
            Look.Answer.Stays -> {
                rest = place?.copy(echo = ended.echo ?: place.echo)
                add(Do.Note("still here"))
            }
            // Next time something moves it tries again.
            Look.Answer.Open -> Unit
        }
        // Somebody walks about at home: look less often, as long as it goes on like this.
        vain++
        calmUntil = now + if (vain == 1) CALM_MS else if (vain <= 6) 2 * CALM_MS else 4 * CALM_MS
    }

    /** It was measured at its resting place. */
    private fun Steps.stay(before: Rest, fix: Fix) {
        val here = before.confirmed(fix, stationaryWifi())
        rest = here
        filter.stay(here.fix.copy(at = fix.at))
        if (!before.isSure) tellRest(here, fix.at)
    }

    /** Here it lies from now on. */
    private fun Steps.settle(place: Rest, now: Long) {
        val here = place.copy(wifi = stationaryWifi())
        trip = null
        look = null
        rest = here
        vain = 0
        lookedAt = now
        calmUntil = now + CALM_MS
        add(Do.Note("rests"))
        tellRest(here, now)
    }

    private fun Steps.tellRest(here: Rest, at: Long) {
        stillAt = at
        val source = if (pace.sos) Source.Sos else if (pace.liveSec != null) Source.Live else Source.Still
        keep(here.fix.copy(at = at), Motion.Still, source, send = true)
    }

    /** Says that the phone is still where it was, for somebody who looks. */
    private fun Steps.confirm(now: Long) {
        val here = rest ?: return
        if (isSurelyHere && kept.let { it == null || now - it.at >= CONFIRM_LEAST_MS }) tellRest(here, now)
    }

    private fun stationaryWifi() = wifi?.takeIf { it !in travelling }

    // ------------------------------------------------------------------ on the way

    /** It has left. The [look] has seen the first steps. */
    private fun Steps.depart(look: Look, fix: Fix) {
        val before = rest
        // Until the first sign it was still there. Otherwise the stay would end up to a quarter of an hour too early.
        if (before != null && before.isSure && look.since - stillAt > 60_000) tellRest(before, look.since)
        val begun = Trip(look.seen)
        trip = begun
        this@Movement.look = null
        rest = null
        vain = 0
        add(Do.Note("moves"))
        keep(fix, begun.motion, if (pace.liveSec == null) Source.Moving else Source.Live, send = true)
    }

    private fun Steps.goOn(trip: Trip, fix: Fix) {
        trip.follow(fix)
        noticeStirred(fix)
        noticeTravellingWifi(trip, fix)
        val place = trip.restsAt(fix, patience(trip, fix.at))
        when {
            place != null -> settle(place, fix.at)
            pace.isWatched -> Unit
            // It rests only after some minutes, but whoever waits for an arrival should not have to wait that long.
            trip.stands(fix) -> if (keptAs != Motion.Still) keep(fix.atRest(), Motion.Still, Source.Moving, send = true)
            isDue(fix) -> keep(fix, trip.motion, Source.Moving)
        }
    }

    /** Under the ground or deep in a building: asking on and on would only empty the battery. */
    private fun Steps.loseTrack(lost: Trip, now: Long) {
        add(Do.Note("no position any more"))
        trip = null
        rest = Rest(lost.last.atRest(), lost.last.at, isSure = false)
        lookedAt = now
        calmUntil = now + CALM_MS
        send = true
    }

    private fun isDue(fix: Fix): Boolean {
        val last = kept ?: return true
        val ms = fix.at - last.at
        val away = last to fix
        // What may be a tremble is not worth a point.
        val tremble = fix.accuracy.coerceAtMost(120f) * if (fix.isMoving) 0.5f else 1.5f
        if (away < maxOf(12f, tremble)) return false
        // The seconds between two positions are never exact.
        if (ms >= pace.everySec * slower() * 900L) return true
        // At speed the metres are covered much sooner. So many points would tell nobody more.
        if (ms >= LEAST_MS && away >= pace.everyM) return true
        val from = last.heading
        val to = fix.heading
        val hasTurned = from != null && to != null && (fix.trueSpeed ?: 0f) >= 2 && abs((to - from + 540) % 360 - 180) > 35
        return hasTurned && ms >= TURN_MS && away >= 25
    }

    /** The satellites have seen the phone go a good way. Trembling around one spot never counts. */
    private fun Steps.noticeStirred(fix: Fix) {
        if (fix.mock || !fix.isMoving) return
        val from = stirredAt
        if (from == null || fix.at - from.at > Trip.MEMORY_MS) {
            stirredAt = fix
        } else if (fix.at - from.at >= 60_000 && (from to fix) - from.accuracy - fix.accuracy >= STIRRED_M) {
            stirredAt = fix
            add(Do.Stirred)
        }
    }

    /** A Wi-Fi that comes along says nothing about where the phone is. */
    private fun noticeTravellingWifi(trip: Trip, fix: Fix) {
        val id = stationaryWifi() ?: return
        val then = trip.lately.firstOrNull { it.at >= wifiSince } ?: return
        if ((then to fix) - then.accuracy - fix.accuracy < TRAVELLED_M) return
        travelling.addLast(id)
        if (travelling.size > 5) travelling.removeFirst()
    }

    /** How long it has to stay in one spot until it rests. */
    private fun patience(trip: Trip, now: Long): Long = when {
        stationaryWifi() != null && now - wifiSince >= WIFI_SETTLED_MS -> REST_WIFI_MS
        // It may be a queue of cars, and a crash can still happen there.
        trip.motion == Motion.Vehicle -> REST_CAR_MS
        else -> REST_MS
    }

    private fun onTheWay(trip: Trip): Ask {
        val isDriving = trip.motion == Motion.Vehicle
        if (isDriving && pace.crash) return Ask(Effort.Precise, CRASH_MS)
        // Nobody may see where it goes. It only has to be noticed when somebody drives.
        if (!pace.shared) return Ask(Effort.Balanced, pace.everySec * 1000L)
        if (isDriving) return Ask(Effort.Precise, DRIVE_MS * slower())
        val seconds = if (pace.crash) minOf(pace.everySec, 30) else pace.everySec
        // Runners and cyclists cover the distance sooner.
        val isQuick = (trip.last.trueSpeed ?: 0f) * seconds > pace.everyM * 1.5f
        return Ask(Effort.Precise, (if (isQuick) minOf(seconds, 20) else seconds) * 1000L * slower())
    }

    private fun slower() = if (pace.thrifty) 2 else 1

    // ------------------------------------------------------------------ for all

    /** With the approximate position there is no resting place and no movement, only a place now and then. */
    private fun Steps.roughly(fix: Fix) {
        val source = if (pace.sos) Source.Sos else if (pace.liveSec != null) Source.Live else Source.Moving
        keep(fix, Motion.Unknown, source, send = true)
    }

    private fun Steps.showLive(fix: Fix) {
        val everyMs = pace.liveSec?.let { it * 1000L } ?: return
        val place = rest
        val trip = trip
        // It takes some seconds until it is clear that somebody has left, but the satellites already see the first steps.
        val isOnTheWay = trip != null || place == null || fix.isMoving && place.fix to fix > maxOf(STEPS_M, fix.accuracy)
        when {
            // The resting place does not tremble like the measurements around it.
            !isOnTheWay -> confirm(fix.at)
            kept.let { it == null || fix.at - it.at >= everyMs * 9 / 10 } -> {
                if (trip?.stands(fix) == true) keep(fix.atRest(), Motion.Still, Source.Live, send = true)
                else keep(fix, trip?.motion ?: Motion.Unknown, Source.Live, send = true)
            }
        }
    }

    /** In the first minutes of an SOS every few seconds. Later, when it lies still, the battery is worth more. */
    private fun sosMs(): Long {
        val isLong = kept.let { it != null && it.at - sosSince > SOS_DENSE_MS }
        return if (isLong && isSurelyHere) SOS_REST_MS else SOS_MS
    }

    private fun Steps.keep(fix: Fix, motion: Motion, source: Source, send: Boolean = false) {
        // The server takes every moment only once.
        if (kept.let { it != null && it.at >= fix.at }) return
        kept = fix
        keptAs = motion
        if (!pace.shared && !pace.isWatched) return
        add(Do.Keep(fix, motion, source))
        if (send) this.send = true
    }

    private inline fun act(block: Steps.() -> Unit): List<Do> = Steps().apply(block).all

    /** What one event leads to. Sending comes last, and once is enough. */
    private class Steps {
        private val list = ArrayList<Do>(4)
        var send = false
        val all: List<Do> get() = if (send) list + Do.Send else list

        fun add(step: Do) {
            list += step
        }
    }

    private companion object {
        const val NEVER = Long.MIN_VALUE / 2

        // Metres.
        const val GOOD_M = 50f
        const val STIRRED_M = 100
        const val TRAVELLED_M = 300
        const val STEPS_M = 25f

        /** A look: with Wi-Fi and masts one position at once and then one every half minute, or with satellites. */
        const val LOOK_MS = 30_000L
        const val STRICT_MS = 3_000L
        const val FRESH_MS = 5_000L
        const val RECENT_MS = 2 * 60_000L

        /** The pause after a look that found nothing. It grows while the looks follow each other. */
        const val CALM_MS = 60_000L
        const val BUSY_MS = 10 * 60_000L

        /** Somebody who walks about within the same Wi-Fi is at home. Only now and then we make sure. */
        const val WIFI_TRUST_MS = 15 * 60_000L
        const val WIFI_AGAIN_MS = 2 * 60_000L
        const val WIFI_SETTLED_MS = 90_000L

        /**
         * How long the satellites are left alone when not even they were heard. As long as nothing moves it is twice as
         * long after every such time, up to two hours.
         */
        const val SEARCH_AGAIN_MS = 15 * 60_000L

        /** How long it has to stay in one spot until it rests. */
        const val REST_MS = 4 * 60_000L
        const val REST_WIFI_MS = 2 * 60_000L
        const val REST_CAR_MS = 6 * 60_000L

        /** So long without any position means that there is none to be had. */
        const val SILENCE_MS = 5 * 60_000L

        /** Between two kept positions on the way, and before and after a corner. */
        const val LEAST_MS = 14_000L
        const val TURN_MS = 5_000L

        const val DRIVE_MS = 15_000L

        /** The crash detector wants to know the speed right before an impact. */
        const val CRASH_MS = 2_000L

        const val PASSIVE_MS = 30_000L

        /** Android gives an approximate position no more often than this. */
        const val ROUGH_MS = 10 * 60_000L

        /** For somebody who looks: the server ends a request after a minute without a word from the phone. */
        const val CONFIRM_MS = 20_000L
        const val CONFIRM_LEAST_MS = 5_000L
        const val LATE_MS = 25_000L
        const val WATCH_MS = 10_000L

        const val SOS_MS = 5_000L
        const val SOS_REST_MS = 30_000L
        const val SOS_DENSE_MS = 15 * 60_000L
    }
}
