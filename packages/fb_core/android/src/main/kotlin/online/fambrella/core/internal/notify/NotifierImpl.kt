package online.fambrella.core.internal.notify

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Bundle
import android.service.notification.StatusBarNotification
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import androidx.core.app.RemoteInput
import androidx.core.graphics.drawable.IconCompat
import java.time.Instant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.launch
import online.fambrella.core.Action
import online.fambrella.core.Envelope
import online.fambrella.core.Face
import online.fambrella.core.FbChannel
import online.fambrella.core.Notifier
import online.fambrella.core.Notify
import online.fambrella.core.Priority
import online.fambrella.core.R
import online.fambrella.core.Ring
import online.fambrella.core.internal.app.pageOf
import online.fambrella.core.internal.inbox.InboxRules
import online.fambrella.core.internal.remind.ReminderPlan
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

        /** A moment of the server's clock on the clock of this phone, in milliseconds since 1970. */
        fun onPhone(at: Instant): Long

        /** Opens the app at a path and takes the notification with [tag] away. */
        fun open(link: String, tag: String?): PendingIntent

        /** Somebody took a notification away for good. */
        fun onCancelled(tag: String)
    }

    private val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    private val _over = MutableSharedFlow<String>(extraBufferCapacity = 64, onBufferOverflow = BufferOverflow.DROP_OLDEST)

    override val over: SharedFlow<String> = _over.asSharedFlow()

    // ------------------------------------------------------------------ showing

    override suspend fun show(envelope: Envelope): Boolean {
        val notify = envelope.notify ?: return false
        val alarm = ringOf(envelope) == Ring.Alarm
        val notification = builder(envelope).build()
        // Nobody else has taken over this alert, so it goes on ringing until somebody looks.
        if (alarm) notification.flags = notification.flags or Notification.FLAG_INSISTENT
        if (!post(envelope.tag, notification)) return false
        if (alarm) scope.launch { calmDown(envelope) }
        summarize(notify.channel)
        // The photo may take a while. Nobody waits for it.
        notify.face?.takeIf(faces::needsLoading)?.let { face -> scope.launch { addPhoto(envelope, face) } }
        return true
    }

    private suspend fun calmDown(envelope: Envelope) {
        delay(RING_MS)
        // Only another channel ends the sound of this one.
        again(envelope, Ring.Card)
    }

    private suspend fun addPhoto(envelope: Envelope, face: Face) {
        faces.load(face, FACE_PX)
        // An alarm that is still ringing would stop with every change.
        if (!faces.needsLoading(face) && ringOf(envelope) != Ring.Alarm) again(envelope, null)
    }

    /** Posts the same once more without a sound, unless something else has happened to it meanwhile. */
    private suspend fun again(envelope: Envelope, ring: Ring?) {
        if (active(envelope.tag)?.notification?.extras?.getString(EXTRA_ENVELOPE) != envelope.id) return
        post(envelope.tag, builder(envelope, ring).setOnlyAlertOnce(true).build())
    }

    /** Shows it without a sound, because it has been there before. */
    suspend fun lay(envelope: Envelope) {
        post(envelope.tag, builder(envelope).setSilent(true).build())
        envelope.notify?.let { summarize(it.channel) }
    }

    override suspend fun builder(envelope: Envelope, ring: Ring?): NotificationCompat.Builder {
        val how = ring ?: ringOf(envelope)
        val notify = envelope.notify ?: return builder(FbChannel.Family, how)
        val texts = host.texts()
        val face = notify.face?.let { faces.cached(it, FACE_PX) }
        return builder(notify.channel, how).apply {
            setContentTitle(notify.title.ifBlank { texts.getString(channels.name(notify.channel)) })
            setContentText(notify.body)
            if (notify.channel == FbChannel.Chat && notify.face != null) {
                setStyle(conversation(envelope, notify, notify.face, face, texts))
            } else {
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
            if (notify.sound == Notify.Sound.None && how == Ring.Channel) setSilent(true)
            for (action in notify.actions) addAction(button(action, envelope, texts))
            addExtras(
                Bundle().apply {
                    putString(EXTRA_ENVELOPE, envelope.id)
                    putString(EXTRA_SUBJECT, InboxRules.subject(envelope))
                    if (isNews(envelope)) putString(EXTRA_PAGE, pageOf(notify.link))
                },
            )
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

    override fun builder(channel: FbChannel, ring: Ring): NotificationCompat.Builder =
        NotificationCompat.Builder(context, channels.id(channel, ring))
            .setSmallIcon(R.drawable.fb_core_umbrella)
            .setColor(if (channel == FbChannel.Sos || ring == Ring.Alarm) SOS else INK)
            // Also lets it through Do Not Disturb wherever alarms may ring.
            .setCategory(if (ring == Ring.Channel) category(channel) else NotificationCompat.CATEGORY_ALARM)
            .apply { if (ring == Ring.Channel && isBundled(channel)) setGroup(groupOf(channel)) }

    /** A conversation keeps the earlier messages, so that nobody has to open the app to follow it. */
    private fun conversation(e: Envelope, n: Notify, face: Face, picture: Bitmap?, texts: Context): NotificationCompat.Style {
        val sender = Person.Builder().setName(face.name).setKey(e.memberId ?: face.name)
            .apply { picture?.let { setIcon(IconCompat.createWithBitmap(it)) } }.build()
        val before = active(e.tag)?.notification?.takeIf { it.extras.getString(EXTRA_ENVELOPE) != e.id }
            ?.let(NotificationCompat.MessagingStyle::extractMessagingStyleFromNotification)
        val me = Person.Builder().setName(texts.getString(R.string.fb_core_me)).setKey("me").build()
        val style = NotificationCompat.MessagingStyle(me)
        before?.messages?.takeLast(7)?.forEach(style::addMessage)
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

    override fun post(tag: String, notification: Notification): Boolean = try {
        val open = channels.isOpen(notification.channelId)
        if (open) manager.notify(tag, ID, if (host.quiet()) hushed(notification) else notification)
        open
    } catch (_: RuntimeException) {
        // For example when the pictures together are too big for Android.
        false
    }

    /** The same notification, but it only lies there. */
    private fun hushed(notification: Notification): Notification = NotificationCompat.Builder(context, notification)
        .setFullScreenIntent(null, false).setSilent(true).setOnlyAlertOnce(true).setLights(0, 0, 0).build()

    // ------------------------------------------------------------------ taking away and changing

    override fun cancel(tag: String) {
        remove(tag)
        host.onCancelled(tag)
    }

    /** Takes a notification away. A reminder behind it goes on. */
    fun remove(tag: String) {
        manager.cancel(tag, ID)
        ended(tag)
        scope.launch { FbChannel.entries.forEach(::summarize) }
    }

    /** Takes away whatever is showing about a subject, see [InboxRules.subject]. */
    fun removeAbout(subject: String) {
        for (n in showing()) if (n.notification.extras.getString(EXTRA_SUBJECT) == subject) remove(n.tag)
    }

    /** The person is looking at this page of the app: what lies there about it is not news any more. */
    fun removePage(page: String) {
        for (n in showing()) if (n.notification.extras.getString(EXTRA_PAGE) == page) remove(n.tag)
    }

    /** Takes everything away, except the permanent notification. */
    fun removeAll() {
        for (n in showing()) manager.cancel(n.tag, n.id)
    }

    /** The person has dealt with an alert on this phone. */
    fun ended(tag: String) {
        _over.tryEmit(tag)
    }

    /**
     * Shows what became of a button press in the notification itself: without buttons, without a sound, and for
     * [forMs] only when that is given. [title] replaces the title when something needs attention.
     */
    fun restate(tag: String, title: String?, text: String, forMs: Long?) {
        val shown = active(tag)?.notification
        // It was wiped away: then only bad news is worth a new one.
        if (shown == null && title == null) return
        val builder = shown?.let { NotificationCompat.Builder(context, it) } ?: builder(FbChannel.Family)
        // A backup alarm rings until its notification moves to a channel without a sound.
        if (shown?.channelId == channels.id(FbChannel.Sos, Ring.Alarm)) builder.setChannelId(channels.id(FbChannel.Sos, Ring.Card))
        builder.clearActions().setStyle(null).setContentText(text).setOngoing(false).setAutoCancel(true)
            .setSilent(true).setOnlyAlertOnce(true).setSubText(null)
        title?.let(builder::setContentTitle)
        forMs?.let(builder::setTimeoutAfter)
        post(tag, builder.build())
    }

    /** The notification that is showing under a tag, or null. */
    fun active(tag: String): StatusBarNotification? = showing().firstOrNull { it.tag == tag && it.id == ID }

    private fun showing(): List<StatusBarNotification> =
        runCatching { manager.activeNotifications.filter { it.tag != null } }.getOrDefault(emptyList())

    // ------------------------------------------------------------------ bundles

    /** Several notifications of one kind lie under one heading instead of filling the screen. */
    private fun summarize(channel: FbChannel) {
        if (!isBundled(channel)) return
        val group = groupOf(channel)
        val children = showing().filter { it.tag != group && it.notification.group == group }
        if (children.size < 2) return manager.cancel(group, ID)
        val newestFirst = children.sortedByDescending { it.notification.`when` }
        val style = NotificationCompat.InboxStyle()
        for (child in newestFirst.take(5)) {
            val extras = child.notification.extras
            val parts = listOf(NotificationCompat.EXTRA_TITLE, NotificationCompat.EXTRA_TEXT).mapNotNull(extras::getCharSequence)
            style.addLine(parts.joinToString("  "))
        }
        post(
            group,
            builder(channel).setContentTitle(host.texts().getString(channels.name(channel)))
                .setStyle(style).setGroupSummary(true).setSilent(true).setAutoCancel(true)
                .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
                .setContentIntent(newestFirst.first().notification.contentIntent)
                .build(),
        )
    }

    // ------------------------------------------------------------------ rules

    /**
     * True for what is over once the person has seen the page it is about. An emergency is not, nor is a reminder:
     * the phone may lie on the table with the app open while a medicine is due.
     */
    fun isNews(e: Envelope): Boolean = e.priority != Priority.Critical && ReminderPlan.idOf(e) == null

    override fun channelId(channel: FbChannel, ring: Ring): String = channels.id(channel, ring)

    override fun isOpen(channel: FbChannel, ring: Ring): Boolean = channels.isOpen(channel, ring)

    /** How the core itself shows an envelope that nobody has taken over. */
    fun ringOf(e: Envelope): Ring = when {
        e.priority != Priority.Critical && e.notify?.sound != Notify.Sound.Urgent -> Ring.Channel
        // It fills the screen, but no sound may give away the one who has called for help.
        InboxRules.isQuiet(e) -> Ring.Card
        else -> Ring.Alarm
    }

    private fun goesToWatch(e: Envelope) = e.priority == Priority.Critical || e.type in watchTypes

    private fun category(channel: FbChannel): String = when (channel) {
        FbChannel.Checkin, FbChannel.Chat -> NotificationCompat.CATEGORY_MESSAGE
        FbChannel.Meds, FbChannel.Mood -> NotificationCompat.CATEGORY_REMINDER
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

    private fun isBundled(channel: FbChannel): Boolean = when (channel) {
        FbChannel.Arrivals, FbChannel.Chat, FbChannel.Lists, FbChannel.Family, FbChannel.Meds, FbChannel.Calendar -> true
        else -> false
    }

    private fun groupOf(channel: FbChannel) = "fambrella.${channel.id}"

    companion object {
        const val INK = 0xFF141E33.toInt()
        const val SOS = 0xFFD4213A.toInt()

        /** The watch app tells Android to leave notifications with this tag alone. */
        const val BRIDGE_TAG = "fambrella_alert"

        /** All notifications have the same id and differ by tag. */
        private const val ID = 2
        private const val EXTRA_ENVELOPE = "online.fambrella.envelope"
        private const val EXTRA_SUBJECT = "online.fambrella.subject"
        private const val EXTRA_PAGE = "online.fambrella.page"
        private const val FACE_PX = 160
        private const val ONE_LINE = 40
        private const val RING_MS = 60_000L
        private val watchTypes = setOf("siren.start", "sos.start", "sos.end", "checkin.ask", "timer.due")
    }
}
