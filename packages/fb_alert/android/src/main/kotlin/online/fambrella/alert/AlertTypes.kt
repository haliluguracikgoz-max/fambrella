package online.fambrella.alert

/** The envelope types this plugin takes over. See the table in `docs/api/device.md`. */
internal object AlertTypes {
    const val SIREN_START = "siren.start"
    const val SIREN_STOP = "siren.stop"
    const val SOS_START = "sos.start"
    const val SOS_UPDATE = "sos.update"
    const val SOS_END = "sos.end"
    const val SOS_REACH = "sos.reach"
    const val CHECKIN_ASK = "checkin.ask"
    const val TIMER_DUE = "timer.due"

    /** Somebody's safety timer ran out and they did not answer. */
    const val TIMER_ALERT = "timer.alert"

    /** The safety timer when it rings from the phone's own alarm, without internet. */
    const val REMINDER_TIMER = "reminder.timer"

    /** Everything else that is critical comes through `FbCoreApi.handleCritical`. */
    val all = setOf(
        SIREN_START, SIREN_STOP, SOS_START, SOS_UPDATE, SOS_END, SOS_REACH, CHECKIN_ASK, TIMER_DUE, TIMER_ALERT, REMINDER_TIMER,
    )
}
