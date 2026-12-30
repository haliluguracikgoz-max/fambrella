package online.fambrella.location

import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.PowerManager
import android.os.SystemClock
import androidx.core.content.ContextCompat
import java.time.Duration
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.merge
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

    override val id = "life"
    override val wanted get() = hub.isAttended
    override val serviceTypes = 0
    override val status = MutableStateFlow<String?>(null)

    override suspend fun run(): Unit = coroutineScope {
        launch { watchScreen() }
        launch { watchBattery() }
        launch { watchMotion() }
        waitForPowerOff()
    }

    private suspend fun watchScreen() {
        val unlocks = UnlockWatch()
        val keyguard = context.getSystemService(KeyguardManager::class.java)
        fun now() = SystemClock.elapsedRealtime()
        fun screenOn() = unlocks.onScreenOn(now(), keyguard.isKeyguardLocked)
        if (context.getSystemService(PowerManager::class.java).isInteractive) screenOn() else unlocks.onScreenOff()
        merge(
            context.broadcasts(Intent.ACTION_SCREEN_ON, Intent.ACTION_SCREEN_OFF, Intent.ACTION_USER_PRESENT).map { it.action },
            // These may switch the screen on.
            core.envelopes.filter { it.priority >= Priority.High }.map { ALERT },
        ).collect { sign ->
            when (sign) {
                Intent.ACTION_SCREEN_ON -> screenOn()
                Intent.ACTION_SCREEN_OFF -> unlocks.onScreenOff()
                Intent.ACTION_USER_PRESENT ->
                    if (unlocks.isPerson(now(), keyguard.isDeviceSecure)) core.reportActivity(ActivityKind.Unlock)
                ALERT -> unlocks.onAlert(now())
            }
        }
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

    /**
     * For a family that wants to know when somebody does not move any more. Whoever looks for positions uses the sensor
     * already and says it, too.
     */
    private suspend fun watchMotion() =
        combine(hub.isRunning, core.config) { isRunning, config -> !isRunning && config?.inactivityEnabled == true }
            .distinctUntilChanged()
            .collectLatest { isOn ->
                while (isOn) {
                    hub.sensor.motion()
                    core.reportActivity(ActivityKind.Motion)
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
        const val MOTION_PAUSE_MS = 10 * 60_000L
        val WORTH: Duration = Duration.ofMinutes(5)
        val PATIENCE: Duration = Duration.ofSeconds(5)
    }
}
