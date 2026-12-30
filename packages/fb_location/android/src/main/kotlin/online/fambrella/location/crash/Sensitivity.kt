package online.fambrella.location.crash

/** How easily an impact is taken for a crash, as the person has set it. */
internal enum class Sensitivity(val rules: Rules) {
    /** Only what is hard to mistake. Also used for impacts that something speaks against, whatever is set. */
    Low(Rules(speedKmh = 40, peakG = 8f, hardMs = 60, changeKmh = 16, clippedMs = 60, stopSec = 7, stillSec = 30)),
    Normal(Rules(speedKmh = 30, peakG = 5f, hardMs = 40, changeKmh = 12, clippedMs = 40, stopSec = 10, stillSec = 20)),
    High(Rules(speedKmh = 24, peakG = 4f, hardMs = 30, changeKmh = 8, clippedMs = 30, stopSec = 15, stillSec = 10));

    companion object {
        /** Reads the name the server uses: `low`, `normal` or `high`. Anything else counts as normal. */
        fun of(id: String): Sensitivity = entries.firstOrNull { it.name.equals(id, ignoreCase = true) } ?: Normal
    }
}

/** What has to come together so that an impact counts as a crash. All of it, one after the other. */
internal class Rules(
    /**
     * The speed with which it came. Below 24 km/h drops, doors and running people look like crashes; the first
     * published detector (WreckWatch, 2011) drew the line there, and makers of phones and apps draw it at about 40.
     */
    val speedKmh: Int,
    /**
     * The hardest moment, without gravity. Emergency braking reaches 1.1 g and a speed hump 1.8 g. A phone in a car
     * that hits another one at 20 km/h felt 3 to 5 g, a phone in a crash at 50 km/h feels 20 g and more.
     */
    val peakG: Float,
    /**
     * How long it is harder than [HARD_G] within [WINDOW_MS]. This tells a crash from a dropped phone: metal folds for
     * 65 to 150 ms, a phone on the floor of a car stops within 1 to 10 ms.
     */
    val hardMs: Int,
    /**
     * How much speed the phone lost or gained within [WINDOW_MS]. Hard braking changes less than 6 km/h in that time.
     * The data recorders of cars start at 8 km/h, airbags open at about 14.
     */
    val changeKmh: Int,
    /** How long the sensor was at its limit. Then nobody knows how hard it was, and this replaces the three above. */
    val clippedMs: Int,
    /** Seconds until it has come down to [STOP_KMH]. Cars roll on for a while, and the satellites notice it late. */
    val stopSec: Int,
    /** Seconds it stands after that. Whoever drives on needs no help. */
    val stillSec: Int,
) {
    companion object {
        /** Real crashes take 65 to 150 ms, and the data recorders of cars look at the same span. */
        const val WINDOW_MS = 150

        /** More than anything that belongs to driving. */
        const val HARD_G = 3f

        /** Below this it is braking or the road and does not count for [changeKmh]. */
        const val FELT_G = 2f

        /** Walking pace and the error of the satellites. */
        const val STOP_KMH = 10f
        const val STILL_KMH = 5f

        /** Between 5 and 8 the satellites may be wrong; faster than this it moves again. */
        const val MOVES_KMH = 8f
    }
}
