package online.fambrella.location

/** How the phone moves. [id] is what the server calls it. */
internal enum class Motion(val id: String) {
    Still("still"),
    Walking("walking"),
    Vehicle("vehicle"),
    Unknown("unknown"),
}

/** Why a position was kept. [id] is what the server calls it. */
internal enum class Source(val id: String) {
    Live("live"),
    Moving("moving"),
    Still("still"),
    Geofence("geofence"),
    Sos("sos"),
    Manual("manual"),
}

/** What is wanted at the moment: from the configuration, a running SOS and the state of the phone. */
internal data class Pace(
    /** On the way a position is due after this many seconds or metres. */
    val everySec: Int = 45,
    val everyM: Int = 75,
    /** At rest the phone says once in this many seconds that it is still there. */
    val restSec: Int = 15 * 60,
    /** Somebody is looking: seconds between two positions. */
    val liveSec: Int? = null,
    /** An SOS of this phone is running. */
    val sos: Boolean = false,
    /** Driving has to be noticed, because crash detection is on. */
    val crash: Boolean = false,
    /** Positions may leave the phone. Without it only crash detection needs them. */
    val shared: Boolean = true,
    /** The person allows the exact position. */
    val precise: Boolean = true,
    /** The battery is nearly empty: being reachable matters more than a detailed track. */
    val thrifty: Boolean = false,
    /** What tells when the phone leaves: its sensor for significant motion, and the geofences of Google Play services. */
    val hasSensor: Boolean = true,
    val hasFences: Boolean = true,
) {
    /** Nothing tells when it leaves. */
    val isBlind: Boolean get() = !hasSensor && !hasFences

    /** True while somebody waits for every position. */
    val isWatched: Boolean get() = sos || liveSec != null
}

/** How much trouble Android should take for a position. */
internal enum class Effort {
    /** None: only listen to what other apps ask for. */
    Free,

    /** Wi-Fi and masts. */
    Balanced,

    /** Satellites. */
    Precise,
}

/** What the phone asks Android for. It ends by itself at [until], so that no bug can leave the satellites on. */
internal data class Ask(val effort: Effort, val everyMs: Long, val until: Long? = null)
