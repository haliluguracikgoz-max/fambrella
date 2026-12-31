package online.fambrella.wear.platform

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import online.fambrella.wear.app
import online.fambrella.wear.core.Event
import online.fambrella.wear.core.Reducer
import online.fambrella.wear.core.WatchState

/**
 * Wakes the app after a restart of the watch, after an update, when notifications were switched on or off, and now and then
 * while a call for help is not delivered. The quick attempts run inside the app and the phone's return wakes it anyway; this
 * is the net below both.
 */
class Wakeup : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val app = context.app
        app.finishing(this) {
            app.look()
            app.core.on(Event.Tick)
            // An alarm rings only once.
            plan(context, app.core.state.value)
            // Ours has no action. All others mean that the system has forgotten what it showed.
            if (intent.action != null) app.showAgain()
        }
    }

    companion object {
        private const val EVERY = 60_000L

        fun plan(context: Context, state: WatchState) {
            val alarms = context.getSystemService(AlarmManager::class.java)
            val wake = PendingIntent.getBroadcast(
                context, 0, Intent(context, Wakeup::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            val next = Reducer.nextDuty(state)
            if (next == null) alarms.cancel(wake)
            else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, maxOf(next, System.currentTimeMillis() + EVERY), wake)
        }
    }
}
