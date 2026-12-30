package online.fambrella.wear

/** Paths of the Wear Data Layer. See "Watch link" in `docs/api/device.md`. */
internal object WatchPaths {
    const val SUMMARY = "/summary"
    const val RESULT = "/result"
    const val ALERT = "/alert"
    const val ALERT_END = "/alert/end"

    /** Envelope types that are forwarded to the watch. */
    val forwarded = setOf("siren.start", "sos.start", "sos.end", "checkin.ask", "timer.due")
}
