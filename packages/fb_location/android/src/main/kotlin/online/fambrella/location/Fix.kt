package online.fambrella.location

/**
 * One position as the phone has measured it.
 *
 * [at] is when it was measured, in milliseconds that go on counting while the phone sleeps
 * (`SystemClock.elapsedRealtime`). All rules of this plugin count in this time: the clock on the wall can be wrong and
 * can be set. It becomes a time for the server only when a position is kept.
 */
internal data class Fix(
    val at: Long,
    val spot: Spot,
    /** Metres around [spot] in which the phone is with a probability of 68 %. */
    val accuracy: Float,
    /** Metres per second, measured by the satellites. Null when nobody measured it. */
    val speed: Float? = null,
    /** How wrong [speed] may be, in metres per second. */
    val speedAccuracy: Float? = null,
    /** Direction of travel in degrees from north. */
    val heading: Float? = null,
    val altitude: Double? = null,
    /** Another app on this phone made it up. */
    val mock: Boolean = false,
) {
    /** Metres to another one. */
    infix fun to(other: Fix): Double = Geo.metres(spot, other.spot)

    /** The measured speed when it can be believed, otherwise null. Null means unknown and never "stands". */
    val trueSpeed: Float?
        get() = speed?.takeIf { accuracy <= 50 && (speedAccuracy == null || speedAccuracy <= maxOf(1.5f, it / 3)) }

    /** The satellites are certain that it walks or drives. For a phone on a table they say up to 0.8. */
    val isMoving: Boolean
        get() = trueSpeed.let { it != null && it >= 1 && it - (speedAccuracy ?: 0.5f) >= 0.4 }

    /** Measured by satellites, with a clear view of them. */
    val isExact: Boolean get() = trueSpeed != null && accuracy <= 30

    /** Leaves out where it is, so that it cannot end up in a log. */
    override fun toString() = "Fix(${at / 1000} s, ±${accuracy.toInt()} m)"
}
