package online.fambrella.core.internal.store

import android.content.Context
import android.content.SharedPreferences
import androidx.core.content.edit
import online.fambrella.core.internal.PhoneState
import online.fambrella.core.internal.Rest
import online.fambrella.core.internal.notify.LockScreen
import online.fambrella.core.internal.notify.ServiceNotice

/**
 * The few plain values that are needed at once when the process starts, before the encrypted storage is open, or
 * that are written often. Nothing personal: language, times, counters.
 */
internal class Prefs(context: Context) : ServiceNotice.Memory, LockScreen.Memory, Rest {
    /** [context] has to be the one whose storage can be read before the first unlock. */
    private val p: SharedPreferences = context.getSharedPreferences("fb_core", Context.MODE_PRIVATE)

    /** The language chosen in the app, or null before the first sign-in. */
    var lang: String?
        get() = p.getString("lang", null)
        set(value) = p.edit { putString("lang", value) }

    /** Whether the service should run. The session itself is encrypted and takes a moment longer to read. */
    var signedIn: Boolean
        get() = p.getBoolean("signedIn", false)
        set(value) = p.edit { putBoolean("signedIn", value) }

    override var paused: Boolean
        get() = p.getBoolean("paused", false)
        set(value) = p.edit { putBoolean("paused", value) }

    override var interrupted: Boolean
        get() = p.getBoolean("interrupted", false)
        set(value) = p.edit { putBoolean("interrupted", value) }

    override var secretly: Boolean
        get() = p.getBoolean("secretly", false)
        set(value) = p.edit { putBoolean("secretly", value) }

    /** Whether the permanent notification is not to be seen on the lock screen, see [LockScreen]. */
    override var keepsAway: Boolean
        get() = p.getBoolean("keepsAway", false)
        set(value) = p.edit { putBoolean("keepsAway", value) }

    override var closed: Boolean
        get() = p.getBoolean("closed", false)
        set(value) = p.edit { putBoolean("closed", value) }

    override var ended: Boolean
        get() = p.getBoolean("ended", false)
        set(value) = p.edit { putBoolean("ended", value) }

    /** Which of these ends was the last we know about, by its time. Android tells the same one again and again. */
    var endSeen: Long
        get() = p.getLong("endSeen", 0)
        set(value) = p.edit { putLong("endSeen", value) }

    /** The server does not know this phone any more, but an SOS still runs on it. */
    var unwanted: Boolean
        get() = p.getBoolean("unwanted", false)
        set(value) = p.edit { putBoolean("unwanted", value) }

    /** The person has signed out here while their SOS was running. */
    var leaving: Boolean
        get() = p.getBoolean("leaving", false)
        set(value) = p.edit { putBoolean("leaving", value) }

    /** When that SOS was over, in milliseconds since 1970; 0 while it runs. */
    var overAt: Long
        get() = p.getLong("overAt", 0)
        set(value) = p.edit { putLong("overAt", value) }

    /** Whether this phone was signed out from elsewhere and nobody has signed in since. */
    var signedOutElsewhere: Boolean
        get() = p.getBoolean("signedOutElsewhere", false)
        set(value) = p.edit { putBoolean("signedOutElsewhere", value) }

    /** Number of the channels that may pass Do Not Disturb. A new number makes new channels. */
    var urgentChannels: Int
        get() = p.getInt("urgentChannels", 1)
        set(value) = p.edit { putInt("urgentChannels", value) }

    /** Whether we were allowed to pass Do Not Disturb when the channels were last made. */
    var mayPass: Boolean
        get() = p.getBoolean("mayPass", false)
        set(value) = p.edit { putBoolean("mayPass", value) }

    /** The last comparison with the server's clock: server, wall, since start, start number. */
    var clock: List<Long>?
        get() = p.getString("clock", null)?.split(' ')?.mapNotNull(String::toLongOrNull)?.takeIf { it.size == 4 }
        set(value) = p.edit { putString("clock", value?.joinToString(" ")) }

    /** Interval per kind of network, as text. */
    var keepalive: String?
        get() = p.getString("keepalive", null)
        set(value) = p.edit { putString("keepalive", value) }

    /** When the server was last heard, on its own clock. */
    var heardAt: Long
        get() = p.getLong("heardAt", 0)
        set(value) = p.edit { putLong("heardAt", value) }

    /** When the person last did something with the phone, on the server's clock. */
    var activityAt: Long
        get() = p.getLong("activityAt", 0)
        set(value) = p.edit { putLong("activityAt", value) }

    /** When this process last knew that it was alive: since start, and the number of that start. */
    var aliveAt: Long
        get() = p.getLong("aliveAt", 0)
        set(value) = p.edit { putLong("aliveAt", value) }

    var aliveBoot: Int
        get() = p.getInt("aliveBoot", -1)
        set(value) = p.edit { putInt("aliveBoot", value) }

    /** The ids of every SOS that has grown out of a call for help, see [online.fambrella.core.internal.queue.sosIdOfHelp]. */
    var helped: Set<String>
        get() = p.getStringSet("helped", null)?.toSet().orEmpty()
        set(value) = p.edit { putStringSet("helped", value) }

    /** The [PhoneState.generation] whose notifications are on the screen. */
    var generation: String?
        get() = p.getString("generation", null)
        set(value) = p.edit { putString("generation", value) }

    /** What the permanent notification showed last. It names nobody. */
    override var look: String?
        get() = p.getString("look", null)
        set(value) = p.edit { putString("look", value) }

    /** When the app was last ended for a long time although it should have run. */
    var endedAt: Long
        get() = p.getLong("endedAt", 0)
        set(value) = p.edit { putLong("endedAt", value) }

    /** When the person was last sent to the page of the phone's maker. */
    var makerVisitedAt: Long
        get() = p.getLong("makerVisitedAt", 0)
        set(value) = p.edit { putLong("makerVisitedAt", value) }

    /** Permissions for which Android shows no dialog any more. */
    var refused: Set<String>
        get() = p.getStringSet("refused", null)?.toSet().orEmpty()
        set(value) = p.edit { putStringSet("refused", value) }

    /** When the person was last told that the service does not run. */
    var stoppedToldAt: Long
        get() = p.getLong("stoppedToldAt", 0)
        set(value) = p.edit { putLong("stoppedToldAt", value) }

    /**
     * Returns when everything set so far is on the disk. Without it Android takes a tenth of a second or more, and what
     * was set just before the process is ended would be lost.
     */
    fun keep() = p.edit(commit = true) {}

    /** Forgets everything about the person; what is known about the phone stays. */
    fun clearPersonal() = p.edit {
        remove("lang")
        remove("signedIn")
        remove("paused")
        remove("interrupted")
        remove("secretly")
        remove("keepsAway")
        remove("ended")
        remove("closed")
        remove("unwanted")
        remove("leaving")
        remove("overAt")
        remove("heardAt")
        remove("activityAt")
        remove("helped")
        remove("stoppedToldAt")
    }
}
