package online.fambrella.core.internal

import android.app.Activity
import android.app.ActivityManager
import android.app.Application
import android.app.ApplicationExitInfo
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioAttributes
import android.media.AudioManager
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.os.UserManager
import android.provider.Settings
import androidx.core.content.ContextCompat
import java.lang.ref.WeakReference
import java.util.Collections
import java.util.WeakHashMap
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import online.fambrella.core.Battery
import online.fambrella.core.DeviceInfo
import online.fambrella.core.NetworkKind
import online.fambrella.core.Ringer
import online.fambrella.core.WithoutPerson

/** [DeviceInfo], and everything else the core wants to know about the phone at this moment. */
internal class PhoneState(private val app: Context) : DeviceInfo {
    private val power = app.getSystemService(Context.POWER_SERVICE) as PowerManager
    private val audio = app.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private val notifications = app.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    private val users = app.getSystemService(Context.USER_SERVICE) as UserManager

    override val network = MutableStateFlow<NetworkKind?>(null)

    override fun battery(): Battery {
        val now = runCatching { app.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED)) }.getOrNull()
        val level = now?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = now?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
        return Battery(
            pct = if (level < 0 || scale <= 0) 0 else (level * 100 / scale).coerceIn(0, 100),
            charging = (now?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) ?: 0) != 0,
        )
    }

    override fun ringer(): Ringer = when {
        inTotalSilence() -> Ringer.TotalSilence
        audio.ringerMode == AudioManager.RINGER_MODE_SILENT -> Ringer.Silent
        audio.ringerMode == AudioManager.RINGER_MODE_VIBRATE -> Ringer.Vibrate
        else -> Ringer.Normal
    }

    /** True while Do Not Disturb mutes even alarms: because it knows no exception, or because this one is switched off. */
    fun inTotalSilence(): Boolean = when (notifications.currentInterruptionFilter) {
        NotificationManager.INTERRUPTION_FILTER_NONE -> true
        NotificationManager.INTERRUPTION_FILTER_PRIORITY -> Build.VERSION.SDK_INT >= 28 && runCatching {
            // From Android 11 on there is an answer that also knows the schedules of the person.
            val policy = if (Build.VERSION.SDK_INT >= 30) notifications.consolidatedNotificationPolicy else notifications.notificationPolicy
            policy.priorityCategories and NotificationManager.Policy.PRIORITY_CATEGORY_ALARMS == 0
        }.getOrDefault(false)
        else -> false
    }

    /** Whether an alarm could be heard right now. */
    fun alarmAudible(): Boolean = !inTotalSilence() && audio.getStreamVolume(AudioManager.STREAM_ALARM) > 0

    /** Whether an alarm sounds at this moment. Android does not say whose it is, but then the phone is loud anyway. */
    fun alarmSounds(): Boolean = audio.activePlaybackConfigurations.any { it.audioAttributes.usage == AudioAttributes.USAGE_ALARM }

    val screenOn: Boolean get() = power.isInteractive
    val dozing: Boolean get() = power.isDeviceIdleMode

    /** False after a restart until the person has unlocked the phone once. */
    val unlockedOnce: Boolean get() = users.isUserUnlocked

    /** Counts how often the phone was switched on. */
    fun bootCount(): Int = Settings.Global.getInt(app.contentResolver, Settings.Global.BOOT_COUNT, 0)

    /** Names this start of the phone and this version of the app. When it changes, Android has lost all notifications. */
    fun generation(): String {
        val updated = runCatching { app.packageManager.getPackageInfo(app.packageName, 0).lastUpdateTime }.getOrDefault(0)
        return "${bootCount()}/$updated"
    }

    /** True when Android sets the clock by itself. */
    fun automaticTime(): Boolean = Settings.Global.getInt(app.contentResolver, Settings.Global.AUTO_TIME, 1) == 1

    /** How the last process of this app ended. Null when Android does not say. */
    private val exit: ApplicationExitInfo? by lazy {
        if (Build.VERSION.SDK_INT < 30) return@lazy null
        val manager = app.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        runCatching { manager.getHistoricalProcessExitReasons(null, 0, 1).firstOrNull() }.getOrNull()
    }

    /** When the person has ended the app in Android's list of active apps. Null when the last process ended otherwise. */
    fun stoppedInListAt(): Long? = exit?.takeIf {
        Build.VERSION.SDK_INT >= 33 && it.reason == ApplicationExitInfo.REASON_USER_REQUESTED && isStopButton(it.description)
    }?.timestamp

    /** Why the last process of this app ended, for the diary. Null when Android does not say. */
    fun lastExit(): String? {
        if (Build.VERSION.SDK_INT < 30) return null
        val info = exit ?: return null
        return when (info.reason) {
            ApplicationExitInfo.REASON_ANR -> "not responding"
            ApplicationExitInfo.REASON_CRASH, ApplicationExitInfo.REASON_CRASH_NATIVE -> "crash"
            ApplicationExitInfo.REASON_LOW_MEMORY -> "low memory"
            ApplicationExitInfo.REASON_SIGNALED -> "signal ${info.status}"
            ApplicationExitInfo.REASON_USER_REQUESTED -> if (stoppedInListAt() != null) "stopped by the person" else "on request"
            ApplicationExitInfo.REASON_USER_STOPPED -> "user stopped"
            ApplicationExitInfo.REASON_PERMISSION_CHANGE -> "permission changed"
            ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE -> "too much battery"
            ApplicationExitInfo.REASON_DEPENDENCY_DIED -> "dependency"
            ApplicationExitInfo.REASON_EXIT_SELF -> "by itself"
            else -> "reason ${info.reason}"
        }
    }

    /** Hears about things that only a running process is told. [heard] gets a short name. */
    fun listen(heard: (String) -> Unit) {
        val names = buildMap {
            put(Intent.ACTION_SCREEN_ON, "screen on")
            put(Intent.ACTION_SCREEN_OFF, "screen off")
            put(Intent.ACTION_USER_PRESENT, "unlock")
            put(Intent.ACTION_USER_UNLOCKED, "first unlock")
            put(Intent.ACTION_POWER_CONNECTED, "charger")
            put(PowerManager.ACTION_DEVICE_IDLE_MODE_CHANGED, "doze")
            put(NotificationManager.ACTION_NOTIFICATION_POLICY_ACCESS_GRANTED_CHANGED, "settings")
            put(NotificationManager.ACTION_INTERRUPTION_FILTER_CHANGED, "settings")
            put(NotificationManager.ACTION_NOTIFICATION_POLICY_CHANGED, "settings")
            if (Build.VERSION.SDK_INT >= 28) {
                put(NotificationManager.ACTION_APP_BLOCK_STATE_CHANGED, "settings")
                put(NotificationManager.ACTION_NOTIFICATION_CHANNEL_BLOCK_STATE_CHANGED, "settings")
            }
        }
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                names[intent.action]?.let(heard)
            }
        }
        // Only Android itself can send these. Still the receiver has to be open to other apps: the unlocking comes from
        // Android's lock screen, which is an app of its own, and a closed receiver hears only the system.
        runCatching {
            ContextCompat.registerReceiver(
                app, receiver, IntentFilter().apply { names.keys.forEach(::addAction) }, ContextCompat.RECEIVER_EXPORTED,
            )
        }
    }
}

/**
 * Whether Android means the button "Stop" in its list of active apps. It gives the same reason for an update, for wiping
 * the app away on some phones and more, and a safety app that stays silent by mistake is the worse fault: so only its
 * own words for this button count.
 */
internal fun isStopButton(words: String?): Boolean = words != null && ("STOP APP" in words || "fully stop" in words)

/**
 * Tells a person who comes to a screen from a screen that only appears. The card of an alert opens by itself. The page
 * below it comes back when the card goes, and when an alert lights a phone on which the app was left open.
 */
internal class Comings {
    private val alone = mutableSetOf<Any>()
    private val covered = Collections.newSetFromMap(WeakHashMap<Any, Boolean>())

    /** A [screen] is there now. Returns whether a person has brought it. */
    fun onStarted(screen: Any, withoutPerson: Boolean): Boolean {
        if (withoutPerson) alone += screen
        return !covered.remove(screen) && !withoutPerson
    }

    /** It is gone. Whoever leaves it themselves comes back as a person; what darkness or an alert covers does not. */
    fun onStopped(screen: Any, isDark: Boolean) {
        alone -= screen
        if (isDark || alone.isNotEmpty()) covered += screen
    }
}

/** Knows whether a screen of the app is visible, and which one is on top. Create it on the main thread. */
internal class Screens(app: Context) {
    private val _visible = MutableStateFlow(false)
    private var started = 0
    private var top = WeakReference<Activity>(null)

    val visible: StateFlow<Boolean> = _visible

    private val power = app.getSystemService(PowerManager::class.java)
    private val comings = Comings()
    private val _arrivals = MutableStateFlow(0)

    /** Counts how often a person has come to a screen of ours in this process, as far as Android lets us tell. */
    val arrivals: StateFlow<Int> = _arrivals

    /** The screen the person is looking at, or null. */
    val current: Activity? get() = top.get()?.takeIf { !it.isFinishing && !it.isDestroyed }

    init {
        (app as? Application)?.registerActivityLifecycleCallbacks(object : Application.ActivityLifecycleCallbacks {
            override fun onActivityStarted(activity: Activity) {
                started++
                _visible.value = true
                if (comings.onStarted(activity, activity is WithoutPerson)) _arrivals.value++
            }

            override fun onActivityStopped(activity: Activity) {
                started = (started - 1).coerceAtLeast(0)
                _visible.value = started > 0
                comings.onStopped(activity, isDark = power?.isInteractive == false)
            }

            override fun onActivityResumed(activity: Activity) {
                top = WeakReference(activity)
            }

            override fun onActivityPaused(activity: Activity) = Unit
            override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) = Unit
            override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) = Unit
            override fun onActivityDestroyed(activity: Activity) = Unit
        })
    }
}
