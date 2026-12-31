package online.fambrella.wear.phone

import com.google.android.gms.wearable.CapabilityInfo
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.WearableListenerService
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import online.fambrella.watchlink.AlertEnd
import online.fambrella.watchlink.Envelope
import online.fambrella.watchlink.Result
import online.fambrella.watchlink.Summary
import online.fambrella.watchlink.WatchLink
import online.fambrella.wear.app
import online.fambrella.wear.core.Event

/** Everything the phone sends. The system starts this service for it, also when the app is not running. */
class PhoneListener : WearableListenerService() {

    override fun onMessageReceived(message: MessageEvent) {
        val event = when (message.path) {
            WatchLink.RESULT -> WatchLink.decode<Result>(message.data)?.let(Event::ResultArrived)
            WatchLink.ALERT -> WatchLink.decode<Envelope>(message.data)?.let(Event::AlertArrived)
            WatchLink.ALERT_END -> WatchLink.decode<AlertEnd>(message.data)?.let { Event.AlertEnded(it.tag) }
            else -> null
        }
        if (event != null) finish { app.core.on(event) }
    }

    override fun onDataChanged(changes: DataEventBuffer) {
        for (change in changes) {
            val path = change.dataItem.uri.path.orEmpty()
            val bytes = change.dataItem.data.takeIf { change.type == DataEvent.TYPE_CHANGED }
            when {
                path == WatchLink.SUMMARY -> {
                    val event =
                        if (change.type == DataEvent.TYPE_DELETED) Event.SummaryGone
                        else bytes?.let { WatchLink.decode<Summary>(it) }?.let(Event::SummaryArrived)
                    if (event != null) finish { app.core.on(event) }
                }
                path.startsWith(WatchLink.AVATAR + "/") -> app.faces.keep(path.substringAfterLast('/'), bytes)
            }
        }
    }

    override fun onCapabilityChanged(capability: CapabilityInfo) = finish { app.look() }

    /**
     * Runs on the main thread and waits for the messages that follow from it. The system may end the process
     * as soon as a callback returns, and an SOS that was waiting for this moment must be out by then.
     */
    private fun finish(work: suspend () -> Unit) = runBlocking(Dispatchers.Main) {
        work()
        app.core.settle()
    }
}
