package online.fambrella.location

import kotlin.math.PI
import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/** A place on the earth, in degrees. */
internal data class Spot(val lat: Double, val lng: Double) {
    /** Leaves out where it is, so that it cannot end up in a log. */
    override fun toString() = "Spot"
}

/** Distances on the earth, exact enough for everything a person can travel in a day. */
internal object Geo {
    private const val EARTH_M = 6_371_000.0
    private const val DEGREE_M = EARTH_M * PI / 180

    private fun radians(degrees: Double) = degrees * PI / 180

    /** Metres from [a] to [b], straight over the ground. */
    fun metres(a: Spot, b: Spot): Double {
        val north = sin(radians(b.lat - a.lat) / 2)
        val east = sin(radians(b.lng - a.lng) / 2)
        val chord = north * north + cos(radians(a.lat)) * cos(radians(b.lat)) * east * east
        return 2 * EARTH_M * asin(min(1.0, sqrt(chord)))
    }

    /** The place some metres to the [east] and [north] of [from]. */
    fun beside(from: Spot, east: Double, north: Double): Spot {
        val lng = from.lng + east / (DEGREE_M * cos(radians(from.lat)))
        return Spot(from.lat + north / DEGREE_M, (lng + 540) % 360 - 180)
    }

    /** The middle of some measurements. The more exact ones count more. */
    fun middle(fixes: List<Fix>): Spot {
        // Measured from the first one, so that the date line does not lie between them.
        val origin = fixes.first().spot
        var weights = 0.0
        var lat = 0.0
        var lng = 0.0
        for (fix in fixes) {
            val weight = 1 / (fix.accuracy.toDouble() * fix.accuracy).coerceAtLeast(25.0)
            weights += weight
            lat += weight * (fix.spot.lat - origin.lat)
            lng += weight * ((fix.spot.lng - origin.lng + 540) % 360 - 180)
        }
        return Spot(origin.lat + lat / weights, (origin.lng + lng / weights + 540) % 360 - 180)
    }
}
