package online.fambrella.core.internal.service

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.PowerManager
import android.os.SystemClock
import online.fambrella.core.FbCore

/**
 * The alarms of the core. They wake the phone from its deepest sleep, exactly when Android allows it and a little
 * later otherwise. All times count from when the phone was switched on, so setting the clock changes nothing. [show]
 * is what opens when somebody taps on a reminder in Android's list of coming alarms.
 */
internal class Alarms(
    private val context: Context,
    /** Whether the protection runs. When it does not, only reminders may wake the phone. */
    private val isWanted: () -> Boolean,
    private val show: () -> PendingIntent,
) {
    /** What an alarm is for. Every purpose has one alarm; setting it again replaces the earlier one. */
    enum class Slot {
        /** No sign of life for 15 minutes: is everything still running? */
        Tick,

        /** The server should have been heard by now, or it is time to try again. */
        Link,

        /** A medicine, an appointment, a timer. */
        Reminder,

        /** Something urgent wants to be sent again. */
        Queue,

        /** The service was ended by somebody else. */
        Restart,

        /** An SOS runs, and nobody has moved this alarm ahead: is the process still there? */
        Sos,
        ;

        val action: String get() = "online.fambrella.core.alarm.$name"

        companion object {
            fun of(action: String?): Slot? = entries.firstOrNull { it.action == action }
        }
    }

    private val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    private val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager

    /** True when Android lets this app ring on the minute. */
    fun canBeExact(): Boolean = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()

    /** Rings at [at], in milliseconds since the phone was switched on. */
    @Synchronized
    fun set(slot: Slot, at: Long) {
        // Whoever began before the end of the protection may only get here after it, see [stop].
        if (slot != Slot.Reminder && !isWanted()) return
        val intent = intent(slot, at)
        try {
            if (slot == Slot.Reminder && !power.isIgnoringBatteryOptimizations(context.packageName)) {
                manager.setAlarmClock(AlarmManager.AlarmClockInfo(onTheWall(at), show()), intent)
            } else {
                manager.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, intent)
            }
        } catch (_: SecurityException) {
            // The person has not allowed exact alarms, and those include alarm clocks.
            val from = if (slot == Slot.Reminder) aimEarly(SystemClock.elapsedRealtime(), at) else at
            runCatching { manager.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, from, intent) }
        }
    }

    /**
     * With battery limits an app may wake a sleeping phone only once in nine minutes, whatever for. An alarm clock is
     * always on time, but Android shows its sign for it, so only what the person waits for is one. It goes by the
     * clock on the wall: when somebody sets that, [FbSystemReceiver] hears it and the alarm is set again.
     */
    private fun onTheWall(at: Long): Long = System.currentTimeMillis() + at - SystemClock.elapsedRealtime()

    @Synchronized
    fun cancel(slot: Slot) {
        manager.cancel(intent(slot))
    }

    /** The protection is not wanted any more. From here on nothing but a reminder wakes the phone. */
    @Synchronized
    fun stop() {
        for (slot in Slot.entries) if (slot != Slot.Reminder) cancel(slot)
    }

    private fun intent(slot: Slot, at: Long? = null): PendingIntent = PendingIntent.getBroadcast(
        context,
        0,
        Intent(context, FbAlarmReceiver::class.java).setAction(slot.action).apply { if (at != null) putExtra(AT, at) },
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    companion object {
        private const val AT = "at"

        /** How many milliseconds after its time this alarm rings. */
        fun lateBy(intent: Intent): Long {
            val now = SystemClock.elapsedRealtime()
            return now - intent.getLongExtra(AT, now)
        }
    }
}

/**
 * When an alarm that must not be exact has to begin so that it has rung by [at]. Android may hold it back for another
 * three quarters of the time it was ahead. When it rings too early, it is simply set again for the rest.
 */
internal fun aimEarly(now: Long, at: Long): Long = if (at <= now) at else now + (at - now) * 4 / 7

/** Receives the alarms of the core. */
class FbAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val slot = Alarms.Slot.of(intent.action) ?: return
        FbCore.impl(context).onAlarm(slot, Alarms.lateBy(intent), goAsync())
    }
}

/** Receives what Android tells everybody: switched on, updated, another time or language. */
class FbSystemReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val event = names[intent.action] ?: return
        FbCore.impl(context).onSystem(event, goAsync())
    }

    private companion object {
        val names = mapOf(
            Intent.ACTION_BOOT_COMPLETED to "boot",
            Intent.ACTION_LOCKED_BOOT_COMPLETED to "boot, still locked",
            "android.intent.action.QUICKBOOT_POWERON" to "boot",
            Intent.ACTION_MY_PACKAGE_REPLACED to "update",
            Intent.ACTION_TIME_CHANGED to "clock set",
            Intent.ACTION_TIMEZONE_CHANGED to "time zone",
            Intent.ACTION_LOCALE_CHANGED to "language",
            "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED" to "exact alarms",
        )
    }
}
