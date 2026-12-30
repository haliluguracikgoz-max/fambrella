package online.fambrella.alert.board

import androidx.core.app.NotificationCompat

/**
 * What a watch gets of a notification. Our own app on the watch gets it from us, so with this tag Android does not bring
 * it a second time. A watch without our app knows no tag: it shows everything that lies on the phone, and buzzes and
 * lights up on the wrist. Whatever is [discreet] therefore never leaves the phone.
 */
internal fun NotificationCompat.Builder.onWatch(discreet: Boolean): NotificationCompat.Builder =
    extend(NotificationCompat.WearableExtender().setBridgeTag("fambrella_alert")).setLocalOnly(discreet)
