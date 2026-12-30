package online.fambrella.core.internal.service

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import online.fambrella.core.FbCore

/**
 * The alarms of the core. They wake the phone from its deepest sleep, exactly when Android allows it and a little
 * later otherwise. All times count from when the phone was switched on, so setting the clock changes nothing.
 */
internal class Alarms(private val context: Context) {
    /** What an alarm is for. Every purpose has one alarm; setting it again replaces the earlier one. */
    enum class Slot {
        /** Every 15 minutes: is everything still running? */
        Tick,

        /** The server should have been heard by now, or it is time to try again. */
        Link,

        /** A medicine, an appointment, a timer. */
        Reminder,

        /** Something urgent wants to be sent again. */
        Queue,

        /** The service was ended by somebody else. */
        Restart,
        ;

        val action: String get() = "online.fambrella.core.alarm.$name"

        companion object {
            fun of(action: String?): Slot? = entries.firstOrNull { it.action == action }
        }
    }

    private val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

    /** True when Android lets this app ring on the minute. */
    fun canBeExact(): Boolean = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()

    /** Rings at [at], in milliseconds since the phone was switched on. */
    fun set(slot: Slot, at: Long) {
        val intent = intent(slot)
        try {
            if (canBeExact()) {
                manager.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, intent)
            } else {
                manager.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, intent)
            }
        } catch (_: SecurityException) {
            // The permission was taken away between the question and the call.
            runCatching { manager.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, intent) }
        }
    }

    fun cancel(slot: Slot) {
        manager.cancel(intent(slot))
    }

    private fun intent(slot: Slot): PendingIntent = PendingIntent.getBroadcast(
        context,
        0,
        Intent(context, FbAlarmReceiver::class.java).setAction(slot.action),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
}

/** Receives the alarms of the core. */
class FbAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val slot = Alarms.Slot.of(intent.action) ?: return
        FbCore.impl(context).onAlarm(slot, goAsync())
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
