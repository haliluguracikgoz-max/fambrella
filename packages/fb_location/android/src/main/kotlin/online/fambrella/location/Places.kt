package online.fambrella.location

import kotlin.math.abs
import online.fambrella.core.Geofence

/** A circle that Google Play services watch for us, also while the app is not running. */
internal data class Fence(
    val id: String,
    val centre: Spot,
    val radiusM: Float,
    /** True for a place of the family, false for the resting place, which only wants to know when it is left. */
    val isPlace: Boolean,
    /** How late the word may come. Later costs less. */
    val withinMs: Int,
) {
    /** True when this one is as good as the [other]. The resting place is measured again and again. */
    fun isLike(other: Fence?): Boolean = this == other || other != null && !isPlace && !other.isPlace &&
        withinMs == other.withinMs && Geo.metres(centre, other.centre) < 30

    companion object {
        const val REST_ID = "rest"

        /** Smaller ones do not work reliably, and the server judges by the positions anyway. */
        private const val LEAST_M = 100f
        private const val PLACE_MS = 2 * 60_000

        /** What Android lets one app have. */
        private const val MOST = 100

        /** The circles to watch: around the resting place, and the places nearest to [here]. */
        fun of(places: List<Geofence>, rest: Rest?, here: Spot?, hasSensor: Boolean): List<Fence> {
            val fences = ArrayList<Fence>()
            if (rest != null) {
                // Behind the motion sensor it is only the second net.
                val withinMs = if (hasSensor) 3 * 60_000 else 60_000
                val radius = (100 + rest.fix.accuracy).coerceIn(120f, 200f)
                fences += Fence(REST_ID, rest.fix.spot, radius, isPlace = false, withinMs)
            }
            val room = MOST - 1
            val nearest = if (places.size > room && here != null) places.sortedBy { Geo.metres(here, it.spot) } else places
            nearest.take(room).mapTo(fences) {
                Fence(it.placeId, it.spot, maxOf(LEAST_M, it.radiusM.toFloat()), isPlace = true, PLACE_MS)
            }
            return fences
        }
    }
}

/** Where a place is. */
internal val Geofence.spot: Spot get() = Spot(lat, lng)

/** Whether somebody at [spot] may just be arriving at a place or leaving it. The server should hear of that at once. */
internal fun List<Geofence>.isNearEdge(spot: Spot): Boolean =
    any { abs(Geo.metres(spot, it.spot) - it.radiusM) <= EDGE_M }

private const val EDGE_M = 250
