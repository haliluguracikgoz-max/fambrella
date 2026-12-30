package online.fambrella.wear.platform

import android.content.Context
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import online.fambrella.watchlink.Summary
import online.fambrella.watchlink.WatchLink
import online.fambrella.wear.core.Alert
import online.fambrella.wear.core.Emergency
import online.fambrella.wear.core.Ending
import online.fambrella.wear.core.Request
import online.fambrella.wear.core.WatchState

/** What must survive a restart of the watch. */
class Store(context: Context) {
    private val prefs = context.getSharedPreferences("watch", Context.MODE_PRIVATE)

    @Serializable
    private data class Saved(
        val summary: Summary? = null,
        val emergency: Emergency? = null,
        val endings: List<Ending> = emptyList(),
        /** Only calls for help. Everything else can be tapped again. */
        val requests: List<Request> = emptyList(),
        val alerts: List<Alert> = emptyList(),
        val answered: List<String> = emptyList(),
        val handled: List<String> = emptyList(),
    )

    fun load(): WatchState {
        val saved = prefs.getString(KEY, null)?.let {
            try {
                WatchLink.json.decodeFromString<Saved>(it)
            } catch (_: SerializationException) {
                null // written by another version: the phone will tell everything again
            }
        } ?: Saved()
        return WatchState(
            summary = saved.summary,
            // An attempt that was under way when the process ended may have reached the phone.
            emergency = saved.emergency?.let { it.copy(left = it.left || it.inFlight > 0, inFlight = 0) },
            endings = saved.endings,
            requests = saved.requests,
            alerts = saved.alerts,
            answered = saved.answered,
            handled = saved.handled,
        )
    }

    fun save(before: WatchState, after: WatchState) {
        val saved = after.saved()
        val last = before.saved()
        if (saved == last) return
        val edit = prefs.edit().putString(KEY, WatchLink.json.encodeToString(saved))
        // A call for help is on disk before anything else happens. Everything else may take its time.
        val urgent = saved.emergency != last.emergency || saved.endings != last.endings || saved.requests != last.requests
        if (urgent) edit.commit() else edit.apply()
    }

    private fun WatchState.saved() =
        Saved(summary, emergency, endings, requests.filter { it.help != null }, alerts, answered, handled)

    private companion object {
        const val KEY = "state"
    }
}
