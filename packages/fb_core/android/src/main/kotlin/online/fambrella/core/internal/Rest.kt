package online.fambrella.core.internal

/**
 * Whether everything stands still on this phone, and why. A new process goes by it from its first moment, before it
 * knows anything else, so all of it is kept.
 */
internal interface Rest {
    /** The person has stopped the protection. */
    var paused: Boolean

    /** The person has ended the app in Android's list of active apps and not started it again. */
    var ended: Boolean

    /** The server has closed even the alarms of this phone, see [online.fambrella.core.DeviceConfig.alarms]. */
    var closed: Boolean

    /** An SOS runs on this phone. It interrupts all of that. */
    var interrupted: Boolean
}

/** What the person wants, unless they are calling for help right now. */
internal val Rest.standsStill: Boolean get() = (paused || ended || closed) && !interrupted

/**
 * Somebody has ended the app in Android's list. During an SOS that changes nothing: whoever holds the phone may be the
 * one the person is afraid of.
 */
internal fun Rest.onEndedInList(signedIn: Boolean) {
    ended = signedIn && !interrupted
}
