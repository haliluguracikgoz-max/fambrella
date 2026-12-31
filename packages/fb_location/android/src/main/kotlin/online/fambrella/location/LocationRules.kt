package online.fambrella.location

import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** Why there are no positions although somebody waits for them. [id] is what Dart calls it. */
internal enum class Obstacle(val id: String) {
    Permission("permission"),
    BackgroundPermission("backgroundPermission"),
    LocationOff("locationOff"),
}

/** Everything that decides whether this phone looks for positions, and what it says about it. */
internal data class Situation(
    val isSignedIn: Boolean = false,
    val isPaused: Boolean = false,
    /** The licence of the person has ended. Then nobody watches over them, and nothing here may cost battery. */
    val isOff: Boolean = false,
    /** The person has signed out during their own SOS. */
    val isLeaving: Boolean = false,
    /** Somebody may see this person, or a trip, a safety timer or an SOS needs the position. */
    val isTracked: Boolean = false,
    /** How many people can see the position now. */
    val viewers: Int = 0,
    val isLive: Boolean = false,
    /** An SOS was started on this phone. It needs the position whatever else is set. */
    val hasSos: Boolean = false,
    val detectsCrashes: Boolean = false,
    /** Android's permissions: exact, approximate, and also while the app is closed. */
    val mayExactly: Boolean = false,
    val mayRoughly: Boolean = false,
    val mayAlways: Boolean = false,
    val isLocationOn: Boolean = true,
    /** Google Play services can be asked. After a restart they cannot until the phone was unlocked once. */
    val hasGoogle: Boolean = true,
    val isAppVisible: Boolean = false,
    /** Already at work. What has begun while the app was open may go on after it. */
    val isRunning: Boolean = false,
) {
    /**
     * The app does its everyday work: the family may see something, and hears of arrivals and departures. When it does
     * not, only an own SOS counts, whatever else the configuration says; after signing out it is the one from before.
     */
    val isInUse: Boolean get() = isSignedIn && !isPaused && !isOff && !isLeaving

    /** Whether it matters that the person uses the phone, that its battery runs down or that it is switched off. */
    val isAttended: Boolean get() = isInUse || isSignedIn && !isPaused && hasSos

    /** Positions may leave the phone. */
    val isShared: Boolean get() = isAttended && (hasSos || isTracked || isLive)

    /** What the person has set in Android. Nobody tells us when that changes, and the family has to hear it. */
    val allowed: List<Boolean> get() = listOf(mayExactly, mayRoughly, mayAlways, isLocationOn)

    /** Somebody or something needs positions. A crash can only be told from the exact speed. */
    val isNeeded: Boolean get() = isShared || isInUse && detectsCrashes && mayExactly

    /** What stands in the way, or null. */
    val obstacle: Obstacle? get() = when {
        !mayExactly && !mayRoughly -> Obstacle.Permission
        !isLocationOn -> Obstacle.LocationOff
        !mayAlways && !isAppVisible && !isRunning -> Obstacle.BackgroundPermission
        else -> null
    }

    /** Whether the worker should run. */
    val isWanted: Boolean get() = isNeeded && obstacle == null

    /** What the ongoing notification says, or null when there is nothing to say. */
    val line: Line? get() = when {
        // Whoever has signed out sees nothing of us any more, except that.
        !isNeeded || isLeaving -> null
        obstacle == Obstacle.LocationOff -> Line.SwitchedOff
        !isShared -> if (obstacle == null) Line.CrashOnly else null
        obstacle == Obstacle.Permission -> Line.NoPermission
        obstacle == Obstacle.BackgroundPermission -> Line.OnlyOpen
        hasSos || isLive && viewers > 0 -> Line.Live
        viewers == 0 -> Line.Recorded
        mayExactly -> Line.Shared(viewers)
        else -> Line.SharedRoughly(viewers)
    }
}

/** What the app shows about it. The names are those in Dart. */
internal data class Outlook(
    val mode: String = OFF,
    /** Why it is paused. */
    val reason: String? = null,
    /** The person allows only the approximate position. */
    val isApproximate: Boolean = false,
) {
    /** For the bridge to Dart. */
    fun toJson(): String = buildJsonObject {
        put("mode", mode)
        put("reason", reason)
        put("approximate", isApproximate)
    }.toString()

    companion object {
        const val OFF = "off"
        const val PAUSED = "paused"

        /** What follows from the [situation]. */
        fun of(situation: Situation, isMoving: Boolean, isServiceRunning: Boolean): Outlook {
            val obstacle = situation.obstacle?.id ?: "service".takeIf { !isServiceRunning }
            return when {
                !situation.isNeeded || !situation.isShared || situation.isLeaving -> Outlook()
                obstacle != null -> Outlook(PAUSED, obstacle)
                situation.hasSos || situation.isLive -> Outlook("live", isApproximate = !situation.mayExactly)
                else -> Outlook(if (isMoving) "moving" else "still", isApproximate = !situation.mayExactly)
            }
        }
    }
}

/** The one sentence about location in the ongoing notification. */
internal sealed interface Line {
    data class Shared(val people: Int) : Line
    data class SharedRoughly(val people: Int) : Line

    /** Somebody looks at this moment. */
    data object Live : Line

    /** For a safety timer, for example: nobody sees it as long as all is well. */
    data object Recorded : Line
    data object CrashOnly : Line
    data object SwitchedOff : Line
    data object NoPermission : Line
    data object OnlyOpen : Line
}
