package online.fambrella.wear

import com.google.android.gms.wearable.CapabilityInfo
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.WearableListenerService
import online.fambrella.core.FbCore

/** Hears the watches. Google's services start it, also when the app is not running. */
class WatchListener : WearableListenerService() {
    private val phone get() = WearPart.start(this, FbCore.get(this))

    override fun onMessageReceived(message: MessageEvent) = phone.received(message.sourceNodeId, message.path, message.data)

    override fun onCapabilityChanged(capability: CapabilityInfo) = phone.changed()
}
