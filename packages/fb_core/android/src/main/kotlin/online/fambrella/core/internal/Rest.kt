package online.fambrella.core.internal

import kotlinx.coroutines.delay
import online.fambrella.core.SosKind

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

/** What would be without an SOS. */
internal val Rest.isAskedToRest: Boolean get() = paused || ended || closed

/** What the person wants, unless they are calling for help right now. */
internal val Rest.standsStill: Boolean get() = isAskedToRest && !interrupted

/**
 * What the pages of the app show. A silent SOS interrupts a stop, but whoever looks at the phone must not see the
 * protection go on by itself, nor that stopping it now changes nothing. [running] is the own SOS, null when there is
 * none; at the end of one that is so a moment before everything stands still again.
 */
internal fun looksStopped(isAskedToRest: Boolean, standsStill: Boolean, running: SosKind?): Boolean =
    standsStill || isAskedToRest && (running == null || running == SosKind.Silent)

/**
 * Somebody has ended the app in Android's list. During an SOS that changes nothing: whoever holds the phone may be the
 * one the person is afraid of.
 */
internal fun Rest.onEndedInList(signedIn: Boolean) {
    ended = signedIn && !interrupted
}

/**
 * Runs for as long as an SOS does, and has an alarm set all the time that is moved ahead before it is due. It rings when
 * this process is gone, and starts the next one: an app that was ended in Android's list is not started again otherwise.
 */
internal suspend fun leaveAlarm(set: (inMs: Long) -> Unit): Nothing {
    while (true) {
        set(COME_BACK_MS)
        delay(COME_BACK_MS / 2)
    }
}

/** With battery limits Android counts the alarms of an hour, and this one also rings while the phone sleeps. */
internal const val COME_BACK_MS = 90_000L
