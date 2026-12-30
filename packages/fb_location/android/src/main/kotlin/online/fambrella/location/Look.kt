package online.fambrella.location

/**
 * One look at whether the phone is still at its resting place.
 *
 * It begins with Wi-Fi and masts, which cost little, and becomes [strict][isStrict] when they leave a doubt: then the
 * satellites decide. Nobody has left because of a single position, unless the satellites have measured it.
 *
 * It [goesOn] as long as the phone moves, unless that is nothing new: somebody walks about at home.
 */
internal class Look(val since: Long, isStrict: Boolean, isShort: Boolean, private val goesOn: Boolean = !isShort) {
    /** What it has found out. */
    enum class Answer {
        /** Nothing yet. */
        Open,
        Stays,

        /** Somebody walks or drives with it. */
        Left,

        /** It lies still, but a little way off. */
        Beside,
    }

    /** True while the satellites are asked. */
    var isStrict = isStrict
        private set

    /** When it ends. */
    var until = since + if (isStrict) STRICT_MS else if (isShort) SHORT_MS else LONG_MS
        private set

    /** Since when the satellites are asked, or null. */
    var strictSince: Long? = if (isStrict) since else null
        private set

    /** Everything it has seen. When the phone has left, that is the beginning of the way. */
    val seen = ArrayList<Fix>()

    private var stays = 0
    private var steps = 0
    private var walksSince = since
    private val doubts = ArrayList<Fix>()
    private val away = ArrayList<Fix>()

    /** Where Wi-Fi and masts said it would be before the satellites were asked. */
    var echo: Spot? = null
        private set

    /** True while nothing speaks against the phone being where it was. */
    val isCalm: Boolean get() = doubts.isEmpty() && away.isEmpty()

    /**
     * True when it has heard enough to say that the phone stays. Whoever has just set out is still close by in the first
     * seconds, so a position from then does not count.
     */
    val isInformed: Boolean get() = isStrict || seen.isNotEmpty() && seen.last().at - since >= FIRST_MS

    /** From when on it is clear that neither Wi-Fi nor masts say anything here, or null when they do. */
    val blindFrom: Long? get() = if (isInformed) null else since + if (seen.isEmpty()) BLIND_MS else SHORT_MS

    /** The place a little way off, for [Answer.Beside]. */
    val beside: Fix get() = doubts.last().atRest().copy(spot = Geo.middle(doubts), accuracy = doubts.minOf { it.accuracy })

    /** One more position, and on which side of the resting place it lies. Null: nobody knows. */
    fun hear(fix: Fix, side: Side?): Answer {
        seen += fix
        steps = if (fix.isMoving) steps + 1 else 0
        if (steps == 1) walksSince = fix.at
        // From one room to the next is a walk of some seconds, too.
        val isIndoors = side == Side.Here && (fix.speed ?: 0f) < Trip.FAST
        if (steps >= 2 && (!isIndoors || fix.at - walksSince >= INDOORS_MS)) return Answer.Left
        if (!isStrict && side != Side.Here && side != null) {
            // Not a word against the resting place yet, but a reason to ask somebody who knows better.
            echo = fix.spot
            askSatellites(fix.at)
            return Answer.Open
        }
        when (side) {
            Side.Here -> {
                stays++
                doubts.clear()
            }
            Side.Doubt -> {
                doubts += fix
                // Too slow for a walk, but it goes on: somebody with a stick, or with a small child.
                if (doubts.first() to fix > maxOf(PROGRESS_M, 2 * fix.accuracy)) return Answer.Left
            }
            Side.Away -> {
                away += fix
                if (fix.trueSpeed != null) return Answer.Left
                if (away.size >= 3 && fix.at - away.first().at >= AWAY_MS) return Answer.Left
            }
            null -> Unit
        }
        // Without the satellites the look goes on, because somebody who has just set out is still close by.
        return if (isStrict && stays >= 2 && steps == 0 && isMostly(stays)) Answer.Stays else Answer.Open
    }

    /** What it has found out when its time is up. */
    fun end(): Answer = when {
        !isInformed -> Answer.Open
        // The satellites see somebody walk, even though it is still close by.
        steps >= 2 -> Answer.Left
        stays > 0 && isMostly(stays) -> Answer.Stays
        away.isNotEmpty() && isMostly(away.size) -> if (away.size >= 2) Answer.Left else Answer.Open
        else -> if (doubts.size >= 2) Answer.Beside else Answer.Open
    }

    /** From now on the satellites decide. */
    fun askSatellites(now: Long) {
        if (isStrict) return
        isStrict = true
        strictSince = now
        stays = 0
        until = now + STRICT_MS
    }

    /**
     * The motion goes on, so look a little longer. When Wi-Fi and masts say nothing, the satellites have to help, if
     * they [may be asked][maySearch] again.
     */
    fun goOn(now: Long, maySearch: Boolean) {
        if (isStrict) return
        val blindFrom = blindFrom
        if (blindFrom != null && now >= blindFrom) {
            if (maySearch) askSatellites(now)
        } else if (goesOn) {
            until = maxOf(until, minOf(now + MORE_MS, since + MOST_MS))
        }
    }

    private fun isMostly(count: Int) = count * 2 > stays + doubts.size + away.size

    private companion object {
        /** With Wi-Fi and masts: a position every half minute. A short look has two of them. */
        const val LONG_MS = 150_000L
        const val SHORT_MS = 45_000L
        const val MORE_MS = 45_000L
        const val MOST_MS = 5 * 60_000L
        const val BLIND_MS = 25_000L
        const val FIRST_MS = 15_000L

        /** With satellites. */
        const val STRICT_MS = 45_000L
        const val AWAY_MS = 20_000L
        const val INDOORS_MS = 8_500L

        /** Metres. */
        const val PROGRESS_M = 20f
    }
}
