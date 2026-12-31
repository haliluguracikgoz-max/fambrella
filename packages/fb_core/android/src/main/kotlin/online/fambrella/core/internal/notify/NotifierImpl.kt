package online.fambrella.core.internal.notify

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Bundle
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import androidx.core.app.RemoteInput
import androidx.core.graphics.drawable.IconCompat
import java.time.Instant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import online.fambrella.core.Action
import online.fambrella.core.Envelope
import online.fambrella.core.Face
import online.fambrella.core.FbChannel
import online.fambrella.core.Notifier
import online.fambrella.core.Notify
import online.fambrella.core.Priority
import online.fambrella.core.R
import online.fambrella.core.Ring
import online.fambrella.core.internal.Lane
import online.fambrella.core.internal.app.pageOf
import online.fambrella.core.internal.inbox.InboxRules
import online.fambrella.core.internal.notify.Tray.Item
import online.fambrella.core.internal.notify.Tray.Place
import online.fambrella.core.internal.remind.ReminderPlan
import online.fambrella.core.int
import online.fambrella.core.obj
import online.fambrella.core.text
import online.fambrella.core.time

/** [Notifier]: turns the `notify` part of an envelope into an Android notification. */
internal class NotifierImpl(
    private val context: Context,
    private val scope: CoroutineScope,
    private val channels: Channels,
    private val faces: FacesImpl,
    private val host: Host,
) : Notifier {
    /** What the notifier needs from the core. */
    interface Host {
        /** A context in the person's language. */
        fun texts(): Context

        /** True while nothing may make a sound or light up. */
        fun quiet(): Boolean

        /** Whether an alarm could be heard. */
        fun canRing(): Boolean

        /** Whether an alarm is heard at this moment. */
        fun rings(): Boolean

        /** The alarm of this envelope is heard at last, after the server was told that it is not, or was told nothing. */
        fun onHeardLate(envelopeId: String)

        /** A moment of the server's clock on the clock of this phone, in milliseconds since 1970. */
        fun onPhone(at: Instant): Long

        /** Opens the app at a path and takes the notification with [tag] away. */
        fun open(link: String, tag: String?): PendingIntent

        /** Somebody took a notification away for good. */
        fun onCancelled(tag: String)
    }

    private val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    private val _over = MutableSharedFlow<String>(extraBufferCapacity = 64, onBufferOverflow = BufferOverflow.DROP_OLDEST)
    private val gate = SoundGate(SystemClock::elapsedRealtime)
    private val lane = Lane(Dispatchers.IO)
    private val tray = Tray(Android(), scope, lane)

    override val over: SharedFlow<String> = _over.asSharedFlow()

    // ------------------------------------------------------------------ showing

    override suspend fun show(envelope: Envelope): Boolean {
        val notify = envelope.notify ?: return false
        val tag = envelope.tag
        val notification = builder(envelope).build()
        suspend fun besides(first: Boolean = false) = lane.run(first) { put(tag, notification, besides = true) }
        val shown = when {
            ringOf(envelope) == Ring.Alarm -> gate.alarm { ring(tag, notification) }
            // Without a sound of its own, but it has to be there at once.
            envelope.priority == Priority.Critical -> besides(first = true)
            needsHearing(envelope) -> gate.question { besides() }
            else -> gate.message { besides() }
        }
        // The photo may take a while. Nobody waits for it.
        if (shown) notify.face?.takeIf(faces::needsLoading)?.let { face -> scope.launch { addPhoto(envelope, face) } }
        return shown
    }

    /**
     * Shows an alarm and listens whether it is heard. When Android has swallowed the sound, see [SoundGate], or was not
     * ready to play it yet, this tries again. Whether it rings in the end is for the caller to find out.
     */
    private suspend fun ring(tag: String, notification: Notification): Boolean {
        // Nobody else has taken over this alert, so it goes on ringing until somebody looks.
        notification.flags = notification.flags or Notification.FLAG_INSISTENT
        var heard = false
        for (listenMs in ATTEMPTS) {
            if (!lane.run(first = true) { post(tag, notification) }) return false
            if (!host.canRing()) break
            heard = withTimeoutOrNull(listenMs) { while (!host.rings()) delay(LISTEN_MS) } != null
            // Or somebody has looked at it meanwhile.
            if (heard || lane.run(first = true) { tray[tag] } == null) break
        }
        scope.launch { keepRinging(tag, envelopeOf(notification), heard) }
        return true
    }

    /**
     * Keeps an alarm ringing for a while and then lets it only lie there. Any other notification that makes a sound
     * ends this one, also that of another app, and during a call it cannot even begin. [known] says whether the server
     * knows that it is heard.
     */
    private suspend fun keepRinging(tag: String, envelopeId: String?, known: Boolean) {
        var heard = known
        for (second in 1..RING_SECONDS) {
            delay(1_000)
            val now = ringing(tag, envelopeId) ?: return
            if (host.rings()) {
                if (!heard) envelopeId?.let(host::onHeardLate)
                heard = true
            }
            // On a phone that does not say what it plays the sound must not stutter.
            else if (host.canRing() && (heard || second % 10 == 0)) lane.run(first = true) { post(tag, now) }
        }
        val now = ringing(tag, envelopeId) ?: return
        // Only another channel ends the sound of this one.
        val calm = Notification.Builder.recoverBuilder(context, now).setChannelId(channels.id(FbChannel.Sos, Ring.Card)).setOnlyAlertOnce(true).build()
        calm.flags = calm.flags and Notification.FLAG_INSISTENT.inv()
        lane.run(first = true) { post(tag, calm) }
    }

    /** The alarm of an envelope, or null when it is over or rings for something else by now. */
    private suspend fun ringing(tag: String, envelopeId: String?): Notification? =
        lane.run(first = true) { tray[tag] }?.notification?.takeIf { isAlarm(it) && envelopeOf(it) == envelopeId }

    /** Goes on with the alarms that rang when this process was killed. Without this nobody would ever end them. */
    suspend fun resume() {
        lane.run(first = false) { tray.tidy() }
        for (item in lane.run(first = true) { tray.items() }) if (isAlarm(item.notification)) scope.launch { keepRinging(item.tag, envelopeOf(item.notification), known = false) }
    }

    private suspend fun addPhoto(envelope: Envelope, face: Face) {
        faces.load(face, FACE_PX)
        // An alarm that is still ringing would stop with every change.
        if (faces.needsLoading(face) || ringOf(envelope) == Ring.Alarm) return
        // Something else may have happened to it meanwhile.
        val notification = builder(envelope).setOnlyAlertOnce(true).build()
        lane.run(first = false) {
            if (tray[envelope.tag]?.notification?.let(::envelopeOf) == envelope.id) post(envelope.tag, notification)
        }
    }

    /** Shows it without a sound, because it has been there before. */
    suspend fun lay(envelope: Envelope) {
        val notification = builder(envelope).setSilent(true).setLocalOnly(true).build()
        lane.run(first = false) { post(envelope.tag, notification) }
    }

    /** Puts other words where it lies, on the watch too, without a sound. Whoever has wiped it away is left alone. */
    suspend fun reword(envelope: Envelope) {
        val notification = builder(envelope).setOnlyAlertOnce(true).build()
        lane.run(first = false) { if (tray[envelope.tag] != null) post(envelope.tag, notification) }
    }

    override suspend fun builder(envelope: Envelope, ring: Ring?): NotificationCompat.Builder {
        val how = ring ?: ringOf(envelope)
        val notify = envelope.notify ?: return builder(FbChannel.Family, how)
        if (InboxRules.isNeutral(envelope)) return neutral(envelope, notify, how)
        val texts = host.texts()
        val face = notify.face?.let { faces.cached(it, FACE_PX) }
        return builder(notify.channel, how).apply {
            setContentTitle(notify.title.ifBlank { texts.getString(channels.name(notify.channel)) })
            setContentText(notify.body)
            if (notify.channel == FbChannel.Chat && notify.face != null) {
                val talk = conversation(envelope, notify, notify.face, face, texts)
                setStyle(talk)
                // As long as everything unread stands here itself, nobody has to count.
                if ((envelope.data.int("unread") ?: 0) > talk.messages.size) setSubText(notify.note)
            } else {
                setSubText(notify.note)
                face?.let(::setLargeIcon)
                if (notify.body.length > ONE_LINE) setStyle(NotificationCompat.BigTextStyle().bigText(notify.body))
            }
            envelope.at?.let { setWhen(host.onPhone(it)).setShowWhen(true) }
            // A reminder that nobody has answered is of no use after its time.
            if (ReminderPlan.idOf(envelope) != null) envelope.data.time("expiresAt")?.let {
                setTimeoutAfter((host.onPhone(it) - System.currentTimeMillis()).coerceAtLeast(60_000))
            }
            setContentIntent(host.open(notify.link ?: "/home", envelope.tag))
            setAutoCancel(!notify.ongoing)
            setOngoing(notify.ongoing)
            if (notify.sound == Notify.Sound.None && how == Ring.Channel || InboxRules.isQuiet(envelope)) setSilent(true)
            for (action in notify.actions) addAction(button(action, envelope, texts))
            addExtras(about(envelope, notify))
            setGroup(if (notify.ongoing) null else Bundles.of(notify.channel, how, asks = notify.actions.any(::isAnswer)))
            // After a restart or a flight Android mutes every app for a while, but not its reminders.
            if (how == Ring.Channel && ReminderPlan.idOf(envelope) != null) setCategory(NotificationCompat.CATEGORY_REMINDER)
            setLocalOnly(InboxRules.staysOnPhone(envelope))
            // The watch gets these from us directly; Android must not send them a second time.
            if (goesToWatch(envelope)) extend(NotificationCompat.WearableExtender().setBridgeTag(BRIDGE_TAG))
            if (how == Ring.Channel && isPrivate(notify.channel)) {
                // On a locked phone Android shows this instead when the person has chosen to hide contents.
                setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                setPublicVersion(
                    builder(notify.channel, how)
                        .setContentTitle(texts.getString(channels.name(notify.channel)))
                        .setContentText(texts.getString(R.string.fb_core_locked_text))
                        .build(),
                )
            } else {
                // An emergency has to be readable without unlocking.
                setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            }
        }
    }

    /** What we have to know of a notification later. Nobody reads it. */
    private fun about(e: Envelope, notify: Notify) = Bundle().apply {
        putString(EXTRA_ENVELOPE, e.id)
        putString(EXTRA_SUBJECT, InboxRules.subject(e))
        if (isNews(e)) putString(EXTRA_PAGE, pageOf(notify.link))
        putString(EXTRA_FAMILY, familyOf(e))
        putBoolean(EXTRA_IN_DANGER, e.type == "sos.start")
    }

    /**
     * Whoever is the danger may stand next to this phone, see [InboxRules.isNeutral]. So it says neither who has called
     * nor for what, not even in what it keeps to itself: Android's history of notifications shows that as well. The page
     * behind it says all of it.
     */
    private fun neutral(e: Envelope, notify: Notify, how: Ring): NotificationCompat.Builder {
        val words = e.data.obj("neutral")
        val isHeard = InboxRules.soundsLikeMessage(e)
        fun said() = (if (isHeard) builder(FbChannel.Chat) else builder(notify.channel, how)).setColor(INK)
            .setContentTitle(words?.text("title")?.ifBlank { null } ?: context.applicationInfo.loadLabel(context.packageManager))
            .setContentText(words?.text("body"))
        return said().setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setPublicVersion(said().build())
            .setContentIntent(host.open(notify.link ?: "/home", e.tag)).setAutoCancel(true)
            .setSilent(!isHeard).setLocalOnly(true)
            .addExtras(about(e, notify).apply { putBoolean(EXTRA_NEUTRAL, true) })
    }

    override fun builder(channel: FbChannel, ring: Ring): NotificationCompat.Builder =
        NotificationCompat.Builder(context, channels.id(channel, ring))
            .setSmallIcon(R.drawable.fb_core_umbrella)
            .setColor(if (channel == FbChannel.Sos || ring == Ring.Alarm) SOS else INK)
            // Also lets it through Do Not Disturb wherever alarms may ring.
            .setCategory(if (ring == Ring.Channel) category(channel) else NotificationCompat.CATEGORY_ALARM)

    /**
     * A conversation keeps the earlier messages, so that nobody has to open the app to follow it. Android writes the
     * name of the sender beside each of them, so [Notify.body] must not say it as well.
     */
    private fun conversation(e: Envelope, n: Notify, face: Face, picture: Bitmap?, texts: Context): NotificationCompat.MessagingStyle {
        val sender = Person.Builder().setName(face.name).setKey(e.memberId ?: face.name)
            .apply { picture?.let { setIcon(IconCompat.createWithBitmap(it)) } }.build()
        val shown = tray[e.tag]?.notification
        val before = shown?.let(NotificationCompat.MessagingStyle::extractMessagingStyleFromNotification)?.messages.orEmpty()
            // It comes once more, for example with the photo: then the last words there are its own.
            .let { if (shown?.let(::envelopeOf) == e.id) it.dropLast(1) else it }
        val me = Person.Builder().setName(texts.getString(R.string.fb_core_me)).setKey("me").build()
        val style = NotificationCompat.MessagingStyle(me)
        before.takeLast(7).forEach(style::addMessage)
        style.addMessage(n.body, e.at?.let(host::onPhone) ?: System.currentTimeMillis(), sender)
        // With the family's or the group's name as title there are more than two people.
        if (n.title.isNotBlank() && n.title != face.name) style.setConversationTitle(n.title).setGroupConversation(true)
        return style
    }

    private fun button(action: Action, envelope: Envelope, texts: Context): NotificationCompat.Action = when (action) {
        is Action.Server -> NotificationCompat.Action.Builder(0, action.label, Press.intent(context, action, envelope))
            .apply {
                if (action.input) {
                    addRemoteInput(RemoteInput.Builder(Press.INPUT).setLabel(texts.getString(R.string.fb_core_reply_hint)).build())
                    setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY)
                    setAllowGeneratedReplies(true)
                }
            }.build()
        is Action.Snooze -> NotificationCompat.Action.Builder(0, action.label, Press.intent(context, action, envelope)).build()
        is Action.Link -> NotificationCompat.Action.Builder(0, action.label, host.open(action.link, envelope.tag)).build()
        is Action.Dial -> NotificationCompat.Action.Builder(0, action.label, dial(action.phone))
            .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_CALL).build()
    }

    private fun dial(phone: String): PendingIntent = PendingIntent.getActivity(
        context, 0,
        Intent(Intent.ACTION_DIAL, Uri.fromParts("tel", phone.filter { it.isDigit() || it == '+' }, null)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    override fun post(tag: String, notification: Notification): Boolean = put(tag, notification, besides = false)

    /** Shows it. [besides] an alarm that rings it comes without a sound, which would end the one of the alarm. */
    private fun put(tag: String, notification: Notification, besides: Boolean): Boolean = try {
        val open = channels.isOpen(notification.channelId)
        if (open) tray.put(tag) { all ->
            val quiet = host.quiet()
            val hush = quiet || besides && host.canRing() && all.any { isAlarm(it.notification) }
            inGroup(tag, if (hush) hushed(notification, staysHere = quiet) else notification)
        }
        open
    } catch (_: RuntimeException) {
        // For example when the pictures together are too big for Android.
        false
    }

    /** What has no place among the news stands alone, also when another plugin has built it. */
    private fun inGroup(tag: String, notification: Notification): Notification =
        if (notification.group in Bundles.shared) notification
        else Notification.Builder.recoverBuilder(context, notification).setGroup(Bundles.alone(tag)).build()

    /** The same notification, but it only lies there. With [staysHere] no watch gets it, see [InboxRules.staysOnPhone]. */
    private fun hushed(notification: Notification, staysHere: Boolean): Notification = NotificationCompat.Builder(context, notification)
        .setFullScreenIntent(null, false).setSilent(true).setOnlyAlertOnce(true).setLights(0, 0, 0)
        .setLocalOnly(staysHere || NotificationCompat.getLocalOnly(notification)).build()

    // ------------------------------------------------------------------ taking away and changing

    override fun cancel(tag: String) {
        tray.take(tag)
        ended(tag)
        host.onCancelled(tag)
    }

    /** The same in its turn, because the server says so. With [first] before everything that waits. */
    suspend fun cancel(tag: String, first: Boolean) {
        remove(tag, first)
        host.onCancelled(tag)
    }

    /** Takes a notification away. A reminder behind it goes on. */
    suspend fun remove(tag: String, first: Boolean = true) {
        lane.run(first) { tray.take(tag) }
        ended(tag)
    }

    /** Takes away whatever is showing about a subject, see [InboxRules.subject]. */
    suspend fun removeAbout(subject: String) = removeWhere { it.notification.extras.getString(EXTRA_SUBJECT) == subject }

    /** The person is looking at this page of the app: what lies there about it is not news any more. */
    suspend fun removePage(page: String) = removeWhere { it.notification.extras.getString(EXTRA_PAGE) == page }

    /**
     * Takes away what these families have left behind, also on the lock screen: the person does not belong to them any
     * more, and nobody else shall read their names. Only somebody who still needs help stays. The server goes on telling
     * about such an SOS, and also when it is over.
     */
    suspend fun removeFamilies(left: Set<String>) = removeWhere {
        val about = it.notification.extras
        about.getString(EXTRA_FAMILY) in left && !about.getBoolean(EXTRA_IN_DANGER)
    }

    /** Takes everything away that is not about an SOS of this phone, for a sign-out in the middle of one. */
    suspend fun removeOthers() = removeWhere { !it.place.urgent || envelopeOf(it.notification) != null }

    /** Takes everything away, except the permanent notification. */
    suspend fun removeAll() = lane.run(first = true) { tray.clear() }

    private suspend fun removeWhere(isMeant: (Item<Notification>) -> Boolean) {
        for (item in lane.run(first = true) { tray.items() }) if (isMeant(item)) remove(item.tag)
    }

    /** The person has dealt with an alert on this phone. */
    fun ended(tag: String) {
        _over.tryEmit(tag)
    }

    /**
     * Shows what became of a button press in the notification itself: without buttons, without a sound, and for
     * [forMs] only when that is given. [title] replaces the title when something needs attention.
     */
    suspend fun restate(tag: String, title: String?, text: String, forMs: Long?) {
        lane.run(first = true) { restateNow(tag, title, text, forMs) }
    }

    private fun restateNow(tag: String, title: String?, text: String, forMs: Long?) {
        val shown = tray[tag]?.notification
        // It was wiped away: then only bad news is worth a new one.
        if (shown == null && title == null) return
        val builder = shown?.let { NotificationCompat.Builder(context, it) } ?: builder(FbChannel.Family)
        // A backup alarm rings until its notification moves to a channel without a sound.
        if (shown != null && isAlarm(shown)) builder.setChannelId(channels.id(FbChannel.Sos, Ring.Card))
        builder.clearActions().setStyle(null).setContentText(text).setOngoing(false).setAutoCancel(true)
            .setSilent(true).setOnlyAlertOnce(true).setSubText(null)
        title?.let(builder::setContentTitle)
        forMs?.let(builder::setTimeoutAfter)
        post(tag, builder.build())
    }

    /** The list of notifications of this app. All have the same id and differ by tag. */
    private inner class Android : Tray.Android<Notification> {
        override fun show(tag: String, notification: Notification) = manager.notify(tag, ID, notification)
        override fun remove(tag: String) = manager.cancel(tag, ID)
        override fun removeAll() = manager.cancelAll()
        override fun active(): List<Item<Notification>>? = runCatching { manager.activeNotifications }.getOrNull()
            ?.filter { it.tag != null && it.id == ID }?.map { Item(it.tag, it.postTime, place(it.notification), it.notification) }

        override fun place(notification: Notification) =
            Place(notification.group.orEmpty(), notification.timeoutAfter, urgent = notification.channelId in urgent())

        override fun heading(group: String, newest: Notification): Notification =
            NotificationCompat.Builder(context, newest.channelId).setSmallIcon(R.drawable.fb_core_umbrella).setColor(newest.color)
                .setContentTitle(
                    if (newest.extras.getBoolean(EXTRA_NEUTRAL)) newest.extras.getCharSequence(Notification.EXTRA_TITLE)
                    else manager.getNotificationChannel(newest.channelId)?.name,
                )
                .setGroup(group).setGroupSummary(true).setSilent(true)
                // It says nothing about anybody. Alone on a watch it would look like something of its own.
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setLocalOnly(group !in Bundles.shared || NotificationCompat.getLocalOnly(newest))
                .setWhen(newest.`when`).setContentIntent(newest.contentIntent).setAutoCancel(true)
                .setOngoing(newest.flags and Notification.FLAG_ONGOING_EVENT != 0).build()

        override fun again(notification: Notification): Notification =
            if (isAlarm(notification)) notification
            else Notification.Builder.recoverBuilder(context, notification).setOnlyAlertOnce(true).build()

        override fun elapsed() = SystemClock.elapsedRealtime()
        override fun wall() = System.currentTimeMillis()
        private fun urgent() = listOf(Ring.Card, Ring.Alarm).map { channels.id(FbChannel.Sos, it) }
    }

    // ------------------------------------------------------------------ rules

    /**
     * True for what is over once the person has seen the page it is about. An emergency is not, nor is a reminder:
     * the phone may lie on the table with the app open while a medicine is due.
     */
    fun isNews(e: Envelope): Boolean = e.priority != Priority.Critical && ReminderPlan.idOf(e) == null

    /** True for what must not lie there unnoticed because a chat message came in the same second. */
    private fun needsHearing(e: Envelope) = e.notify?.channel == FbChannel.Checkin || ReminderPlan.idOf(e) != null

    /** The family it is about. A reminder of this phone names it only in its link. */
    private fun familyOf(e: Envelope): String? =
        e.familyId ?: e.notify?.link?.let { Uri.parse(it) }?.takeIf(Uri::isHierarchical)?.getQueryParameter("family")

    /** True for a button that answers somebody, and does not only open something. */
    private fun isAnswer(action: Action) = action is Action.Server || action is Action.Snooze

    /** True for a notification that rings by itself. */
    private fun isAlarm(n: Notification) = n.channelId == channels.id(FbChannel.Sos, Ring.Alarm)

    /** The envelope behind a notification, or null when there is none. */
    private fun envelopeOf(n: Notification): String? = n.extras.getString(EXTRA_ENVELOPE)

    override fun channelId(channel: FbChannel, ring: Ring): String = channels.id(channel, ring)

    override fun isOpen(channel: FbChannel, ring: Ring): Boolean = channels.isOpen(channel, ring)

    /** How the core itself shows an envelope that nobody has taken over. */
    fun ringOf(e: Envelope): Ring = when {
        e.priority != Priority.Critical && e.notify?.sound != Notify.Sound.Urgent -> Ring.Channel
        // No sound may give away the one who has called for help.
        InboxRules.isQuiet(e) -> Ring.Card
        else -> Ring.Alarm
    }

    private fun goesToWatch(e: Envelope) = e.priority == Priority.Critical || e.type in watchTypes

    private fun category(channel: FbChannel): String = when (channel) {
        FbChannel.Chat -> NotificationCompat.CATEGORY_MESSAGE
        // Android never mutes these, not even right after a restart or a flight. "Are you OK?" often waits just then.
        FbChannel.Checkin, FbChannel.Meds, FbChannel.Mood -> NotificationCompat.CATEGORY_REMINDER
        FbChannel.Calendar -> NotificationCompat.CATEGORY_EVENT
        FbChannel.Lists, FbChannel.Family -> NotificationCompat.CATEGORY_SOCIAL
        FbChannel.Service -> NotificationCompat.CATEGORY_SERVICE
        FbChannel.Sos, FbChannel.Siren, FbChannel.Safety, FbChannel.Arrivals, FbChannel.Health -> NotificationCompat.CATEGORY_STATUS
    }

    /** What strangers must not read on a locked phone. */
    private fun isPrivate(channel: FbChannel): Boolean = when (channel) {
        FbChannel.Sos, FbChannel.Siren, FbChannel.Checkin, FbChannel.Safety, FbChannel.Service, FbChannel.Health -> false
        else -> true
    }

    companion object {
        const val INK = 0xFF141E33.toInt()
        const val SOS = 0xFFD4213A.toInt()

        /** The watch app tells Android to leave notifications with this tag alone. */
        const val BRIDGE_TAG = "fambrella_alert"

        private const val ID = 2
        private const val EXTRA_ENVELOPE = "online.fambrella.envelope"
        private const val EXTRA_SUBJECT = "online.fambrella.subject"
        private const val EXTRA_PAGE = "online.fambrella.page"
        private const val EXTRA_FAMILY = "online.fambrella.family"
        private const val EXTRA_IN_DANGER = "online.fambrella.inDanger"
        private const val EXTRA_NEUTRAL = "online.fambrella.neutral"
        private const val FACE_PX = 160
        private const val ONE_LINE = 40
        private const val RING_SECONDS = 60

        /**
         * So long each attempt to ring has to be heard. The second comes after Android's own second, and the server
         * has to know after three whether it rings, see `docs/api/device.md` "Reached".
         */
        private val ATTEMPTS = listOf(1_050L, 1_050L, 750L)
        private const val LISTEN_MS = 50L
        private val watchTypes = setOf("siren.start", "sos.start", "sos.end", "checkin.ask", "timer.due")
    }
}
