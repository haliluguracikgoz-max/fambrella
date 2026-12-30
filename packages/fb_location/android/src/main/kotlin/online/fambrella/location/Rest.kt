package online.fambrella.location

/** Where a position lies, seen from the resting place. */
internal enum class Side {
    Here,

    /** A little away. It may be the error of the measurement or the first steps. */
    Doubt,
    Away,
}

/** Where the phone lies. */
internal data class Rest(
    /** The place, and how exactly it is known. */
    val fix: Fix,
    /** Since when it has been here. */
    val since: Long,
    /** False when it may have left without anybody noticing, for example while it was switched off. */
    val isSure: Boolean,
    /** The Wi-Fi connection it had here. While that one stands, it has hardly left. */
    val wifi: Long? = null,
    /** Where Wi-Fi and masts believe this place to be, when the satellites see it elsewhere. */
    val echo: Spot? = null,
) {
    /** Where [other] lies, or null when it is too vague to tell. */
    fun sideOf(other: Fix): Side? {
        val away = fix to other
        val error = other.accuracy
        val isVague = fix.accuracy > VAGUE_M
        val reach = maxOf(HOME_M, fix.accuracy.coerceAtMost(VAGUE_M))
        return when {
            isVague && error < fix.accuracy && away <= 2 * fix.accuracy -> Side.Here
            echo != null && other.speed == null && Geo.metres(echo, other.spot) <= HOME_M -> Side.Here
            error > VAGUE_M -> if (away > 3 * error + FAR_M) Side.Doubt else null
            away <= reach -> Side.Here
            away - error > FAR_M -> Side.Away
            else -> Side.Doubt
        }
    }

    /** The same place after [other] was measured there. A clearly better measurement makes it more exact. */
    fun confirmed(other: Fix, wifi: Long?): Rest {
        val isBetter = other.accuracy < fix.accuracy * 0.7f && (fix to other <= HOME_M || fix.accuracy > VAGUE_M)
        return copy(fix = if (isBetter) other.atRest() else fix, isSure = true, wifi = wifi)
    }

    private companion object {
        /** Metres. A phone that lies on a table is measured this far away from itself. */
        const val HOME_M = 60f
        const val FAR_M = 100f
        const val VAGUE_M = 100f
    }
}

/** The place without how somebody moved when it was measured. */
internal fun Fix.atRest() = copy(speed = null, speedAccuracy = null, heading = null)
