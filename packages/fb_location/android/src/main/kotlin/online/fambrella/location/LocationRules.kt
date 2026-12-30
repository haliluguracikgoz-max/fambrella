package online.fambrella.location

import online.fambrella.core.GuardState

/** Decisions without Android types, so that they can be tested on the PC. */
internal object LocationRules {
    /** The worker runs while somebody may see this person and Android lets us look. */
    fun wanted(trackingEnabled: Boolean, permission: GuardState): Boolean =
        trackingEnabled && permission == GuardState.Ok
}
