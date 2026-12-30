package online.fambrella.core.internal.notify

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationChannelGroup
import android.app.NotificationManager
import android.content.ContentResolver
import android.content.Context
import android.media.AudioAttributes
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.annotation.RawRes
import androidx.annotation.StringRes
import online.fambrella.core.FbChannel
import online.fambrella.core.R
import online.fambrella.core.Ring
import online.fambrella.core.internal.store.Prefs

/**
 * The notification channels as the settings of Android show them. The person can change every one of them, and what
 * the app chose first stays: another sound or importance needs another id, hence the [Line.revision].
 */
internal class Channels(private val context: Context, private val prefs: Prefs) {
    private val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    private enum class Group(@StringRes val label: Int) {
        Urgent(R.string.fb_core_group_urgent),
        Daily(R.string.fb_core_group_daily),
        App(R.string.fb_core_group_app),
        ;

        val id = name.lowercase()
    }

    /** One line in the settings. */
    private enum class Line(
        val group: Group,
        val importance: Int,
        @StringRes val label: Int,
        @StringRes val text: Int,
        val tone: Tone = Tone.Default,
        /** Goes up when the sound or the importance changes; the old channel is deleted then. */
        val revision: Int = 1,
    ) {
        // Everything that fills the screen. fb_alert plays the sound, so that nobody can switch it off by accident.
        Card(Group.Urgent, HIGH, R.string.fb_core_channel_card, R.string.fb_core_channel_card_text, Tone.None),
        Alarm(Group.Urgent, HIGH, R.string.fb_core_channel_alarm, R.string.fb_core_channel_alarm_text, Tone.Alarm),
        Checkin(Group.Urgent, HIGH, R.string.fb_core_channel_checkin, R.string.fb_core_channel_checkin_text),
        Safety(Group.Urgent, HIGH, R.string.fb_core_channel_safety, R.string.fb_core_channel_safety_text),
        Arrivals(Group.Daily, MIDDLE, R.string.fb_core_channel_arrivals, R.string.fb_core_channel_arrivals_text, Tone.Arrive),
        Meds(Group.Daily, HIGH, HealthTexts.meds, HealthTexts.medsText, Tone.Soft),
        Chat(Group.Daily, HIGH, R.string.fb_core_channel_chat, R.string.fb_core_channel_chat_text),
        Calendar(Group.Daily, HIGH, R.string.fb_core_channel_calendar, R.string.fb_core_channel_calendar_text, Tone.Soft),
        Lists(Group.Daily, MIDDLE, R.string.fb_core_channel_lists, R.string.fb_core_channel_lists_text, Tone.Soft),
        Mood(Group.Daily, MIDDLE, HealthTexts.mood, HealthTexts.moodText, Tone.Soft),
        Family(Group.Daily, MIDDLE, R.string.fb_core_channel_family, R.string.fb_core_channel_family_text, Tone.Soft),

        // The lock screen leaves out what is less important. There everybody shall see that the location is shared, and
        // reach the health card in an emergency. Both are without a sound.
        Service(Group.App, MIDDLE, R.string.fb_core_channel_service, R.string.fb_core_channel_service_text, Tone.None, revision = 2),
        Health(Group.App, MIDDLE, HealthTexts.card, HealthTexts.cardText, Tone.None, revision = 2),
        ;

        val urgent get() = group == Group.Urgent

        /** False for what is left out of this build. */
        val exists get() = label != 0

        /** Rings also while the phone is on "Do Not Disturb", once the person has allowed it. */
        val passes get() = this == Card || this == Alarm
    }

    private enum class Tone { None, Default, Soft, Arrive, Alarm }

    /** Creates or renames all channels. [texts] is a context in the person's language. */
    fun create(texts: Context) {
        manager.createNotificationChannelGroups(Group.entries.map { NotificationChannelGroup(it.id, texts.getString(it.label)) })
        val lines = Line.entries.filter(Line::exists)
        manager.createNotificationChannels(lines.map { make(it, texts) })
        renewPassing(texts)
        // Channels of earlier versions of this app would only confuse in the settings.
        val current = lines.map(::idOf).toSet()
        val ours = Group.entries.map { it.id }.toSet()
        manager.notificationChannels.filter { it.id !in current && it.group in ours }
            // Android refuses that while a service still shows something in it.
            .forEach { runCatching { manager.deleteNotificationChannel(it.id) } }
    }

    /**
     * Android may look only at a new channel to see whether it wants to pass Do Not Disturb. So right after the person
     * has allowed it, those channels are made anew. Only then: later it is their own choice in the settings.
     */
    private fun renewPassing(texts: Context) {
        val allowed = manager.isNotificationPolicyAccessGranted
        val passing = Line.entries.filter { it.passes }
        if (allowed && !prefs.mayPass && passing.any { manager.getNotificationChannel(idOf(it))?.canBypassDnd() == false }) {
            prefs.urgentChannels++
            manager.createNotificationChannels(passing.map { make(it, texts) })
        }
        prefs.mayPass = allowed
    }

    /** Makes sure that the channel of the permanent notification exists; without it Android ends the app. */
    fun ensureService(texts: Context) {
        if (manager.getNotificationChannel(idOf(Line.Service)) == null) create(texts)
    }

    private fun idOf(line: Line): String = "${line.name.lowercase()}.${if (line.passes) prefs.urgentChannels else line.revision}"

    /** The id Android knows a channel by. */
    fun id(channel: FbChannel, ring: Ring): String = idOf(line(channel, ring))

    /** The name of a channel in the person's language. */
    @StringRes
    fun name(channel: FbChannel): Int = line(channel, Ring.Channel).label

    /** True when the person has not switched this channel off, nor its group, nor all notifications. */
    fun isOpen(channel: FbChannel, ring: Ring): Boolean = isOpen(id(channel, ring))

    /** The same by id. */
    fun isOpen(id: String): Boolean {
        if (!manager.areNotificationsEnabled()) return false
        val c = manager.getNotificationChannel(id) ?: return true
        if (c.importance == NotificationManager.IMPORTANCE_NONE) return false
        if (Build.VERSION.SDK_INT < 28) return true
        return c.group?.let(manager::getNotificationChannelGroup)?.isBlocked != true
    }

    /** The first urgent channel the person has switched off, or null. */
    fun firstClosedUrgent(): String? = Line.entries.filter { it.urgent }.map(::idOf).firstOrNull { !isOpen(it) }

    private fun line(channel: FbChannel, ring: Ring): Line = wanted(channel, ring).let { if (it.exists) it else Line.Family }

    private fun wanted(channel: FbChannel, ring: Ring): Line = when (ring) {
        Ring.Card -> Line.Card
        Ring.Alarm -> Line.Alarm
        Ring.Channel -> when (channel) {
            // "Zeynep is safe" must not ring like an alarm.
            FbChannel.Sos, FbChannel.Siren, FbChannel.Safety -> Line.Safety
            FbChannel.Checkin -> Line.Checkin
            FbChannel.Arrivals -> Line.Arrivals
            FbChannel.Meds -> Line.Meds
            FbChannel.Chat -> Line.Chat
            FbChannel.Calendar -> Line.Calendar
            FbChannel.Lists -> Line.Lists
            FbChannel.Mood -> Line.Mood
            FbChannel.Family -> Line.Family
            FbChannel.Service -> Line.Service
            FbChannel.Health -> Line.Health
        }
    }

    private fun make(line: Line, texts: Context) =
        NotificationChannel(idOf(line), texts.getString(line.label), line.importance).apply {
            group = line.group.id
            description = texts.getString(line.text)
            setShowBadge(line.group != Group.App)
            when (line.tone) {
                Tone.None -> setSound(null, null)
                Tone.Default -> setSound(Settings.System.DEFAULT_NOTIFICATION_URI, ordinary)
                Tone.Soft -> setSound(sound(R.raw.fb_core_soft), ordinary)
                Tone.Arrive -> setSound(sound(R.raw.fb_core_arrive), ordinary)
                Tone.Alarm -> setSound(sound(R.raw.fb_core_alarm), alarm)
            }
            enableVibration(line.tone != Tone.None && line.importance >= MIDDLE)
            if (line.passes) {
                // Only has an effect once the person has allowed it, see Guard.SilentOverride.
                setBypassDnd(true)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                enableLights(true)
            }
            if (line == Line.Alarm) vibrationPattern = longArrayOf(0, 600, 300, 600, 300, 900)
        }

    private fun sound(@RawRes id: Int): Uri = Uri.Builder().scheme(ContentResolver.SCHEME_ANDROID_RESOURCE)
        .authority(context.packageName).appendPath("raw").appendPath(context.resources.getResourceEntryName(id)).build()

    private companion object {
        const val HIGH = NotificationManager.IMPORTANCE_HIGH
        const val MIDDLE = NotificationManager.IMPORTANCE_DEFAULT
        val alarm: AudioAttributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
        val ordinary: AudioAttributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
    }
}
