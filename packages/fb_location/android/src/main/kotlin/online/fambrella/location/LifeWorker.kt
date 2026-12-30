package online.fambrella.location

import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioAttributes
import android.media.AudioManager
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import androidx.core.content.ContextCompat
import java.time.Duration
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.flow.onStart
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import online.fambrella.core.ActivityKind
import online.fambrella.core.FbCoreApi
import online.fambrella.core.Priority
import online.fambrella.core.ServiceWorker
import online.fambrella.core.toIso
import online.fambrella.core.toJson

/**
 * Notices that a person uses or carries this phone, and when it is about to fall silent. Runs while somebody is signed
 * in, also when nobody can see the position, but not when their licence has ended.
 */
internal class LifeWorker(private val core: FbCoreApi, private val hub: Hub) : ServiceWorker {
    private val context = core.storage.context
    private val keyguard = context.getSystemService(KeyguardManager::class.java)
    private val audio = context.getSystemService(AudioManager::class.java)

    override val id = "life"
    override val wanted get() = hub.isAttended
    override val serviceTypes = 0
    override val status = MutableStateFlow<String?>(null)

    override suspend fun run(): Unit = coroutineScope {
        launch { watchUse() }
        launch { watchBattery() }
        launch { watchMotion() }
        waitForPowerOff()
    }

    /** See [UseWatch]. While the screen is lit the processor is awake anyway, so a look every minute costs nothing. */
    private suspend fun watchUse() {
        val use = UseWatch()
        fun now() = SystemClock.elapsedRealtime()
        fun screenOn() = use.onScreenOn(now(), keyguard.isKeyguardLocked)
        merge(
            // The lock screen is an app of its own. All five are Android's own, no other app may send them.
            context.broadcasts(
                Intent.ACTION_SCREEN_ON, Intent.ACTION_SCREEN_OFF, Intent.ACTION_USER_PRESENT,
                Intent.ACTION_DREAMING_STARTED, Intent.ACTION_DREAMING_STOPPED,
                fromApps = true,
            ).map { it.action },
            // These may switch the screen on.
            core.envelopes.filter { it.priority >= Priority.High }.map { ALERT },
        ).onStart {
            emit(if (context.getSystemService(PowerManager::class.java).isInteractive) Intent.ACTION_SCREEN_ON else null)
        }.collectLatest { sign ->
            when (sign) {
                Intent.ACTION_SCREEN_ON, Intent.ACTION_DREAMING_STOPPED -> screenOn()
                Intent.ACTION_SCREEN_OFF, Intent.ACTION_DREAMING_STARTED -> use.onScreenOff()
                Intent.ACTION_USER_PRESENT -> if (use.isOpened(now(), look())) core.reportActivity(ActivityKind.Unlock)
                ALERT -> use.onAlert(now())
            }
            while (true) {
                if (use.isUsed(now(), look())) core.reportActivity(ActivityKind.Unlock)
                if (!use.isOpen) break
                delay(LOOK_MS)
            }
        }
    }

    private fun look(): UseWatch.Look {
        val usages = audio.activePlaybackConfigurations.map { it.audioAttributes.usage }
        val settings = context.contentResolver
        return UseWatch.Look(
            isLocked = keyguard.isKeyguardLocked,
            isSecure = keyguard.isDeviceSecure,
            isOurs = core.appVisible.value,
            isRinging = audio.mode == AudioManager.MODE_RINGTONE || AudioAttributes.USAGE_ALARM in usages ||
                AudioAttributes.USAGE_NOTIFICATION_RINGTONE in usages,
            isPlaying = usages.isNotEmpty(),
            // Only Android's own telephone may say so, and only once somebody has dialled or answered.
            isCalling = audio.mode == AudioManager.MODE_IN_CALL,
            darkAfterMs = Settings.System.getLong(settings, Settings.System.SCREEN_OFF_TIMEOUT, DARK_MS),
            staysLit = Settings.Global.getInt(settings, Settings.Global.STAY_ON_WHILE_PLUGGED_IN, 0) != 0,
        )
    }

    private suspend fun watchBattery() {
        val watch = BatteryWatch()
        merge(
            hub.pings(),
            context.broadcasts(Intent.ACTION_BATTERY_LOW, Intent.ACTION_POWER_CONNECTED, Intent.ACTION_POWER_DISCONNECTED),
        ).collect {
            val battery = core.device.battery()
            val alertPct = core.config.value?.batteryAlertPct ?: return@collect
            if (watch.isNews(battery.pct, battery.charging, alertPct)) core.signOfLife("the battery is low")
        }
    }

    /** For a family that wants to know when somebody is quiet for long. Whoever looks for positions does the same. */
    private suspend fun watchMotion() =
        combine(hub.isRunning, core.config) { isRunning, config -> !isRunning && config?.inactivityEnabled == true }
            .distinctUntilChanged()
            .collectLatest { isOn ->
                while (isOn) {
                    hub.sensor.motion()
                    hub.onStirred()
                    val since = SystemClock.elapsedRealtime()
                    // A timer alone would stand still while the phone sleeps.
                    withTimeoutOrNull(MOTION_PAUSE_MS) {
                        hub.pings().first { SystemClock.elapsedRealtime() - since >= MOTION_PAUSE_MS / 2 }
                    }
                }
            }

    /** Android tells it only to apps that run, and waits ten seconds for all of them together. */
    private suspend fun waitForPowerOff() {
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                // Android restarts itself without switching the phone off.
                if (intent.getBooleanExtra("android.intent.extra.SHUTDOWN_USERSPACE_ONLY", false)) return
                val pending = goAsync()
                core.scope.launch {
                    try {
                        sayGoodbye()
                    } finally {
                        pending.finish()
                    }
                }
            }
        }
        val filter = IntentFilter(Intent.ACTION_SHUTDOWN).apply {
            // Some makers switch off in a way of their own.
            addAction("android.intent.action.QUICKBOOT_POWEROFF")
            addAction("com.htc.intent.action.QUICKBOOT_POWEROFF")
            priority = IntentFilter.SYSTEM_HIGH_PRIORITY
        }
        ContextCompat.registerReceiver(context, receiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED)
        try {
            awaitCancellation()
        } finally {
            context.unregisterReceiver(receiver)
        }
    }

    private suspend fun sayGoodbye() {
        val at = core.now()
        val body = buildJsonObject {
            put("at", at.toIso())
            put("battery", core.device.battery().toJson())
        }
        // Whoever hears of it only when the phone is on again learns nothing.
        val word = core.queue.enqueue("/device/power-off", body, "power-off", at.plus(WORTH), urgent = true, replace = true)
        hub.onPowerOff()
        hub.note("the phone is being switched off: ${word.await(PATIENCE)}")
    }

    private companion object {
        const val ALERT = "alert"
        const val LOOK_MS = 60_000L
        const val DARK_MS = 60_000L
        const val MOTION_PAUSE_MS = 5 * 60_000L
        val WORTH: Duration = Duration.ofMinutes(5)
        val PATIENCE: Duration = Duration.ofSeconds(5)
    }
}
