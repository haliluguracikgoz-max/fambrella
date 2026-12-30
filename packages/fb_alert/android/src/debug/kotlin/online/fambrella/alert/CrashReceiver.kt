package online.fambrella.alert

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * A crash without a crash, for the proof on a phone: `adb shell am broadcast -n <app>/online.fambrella.alert.CrashReceiver`.
 * Only in debug builds, and only a terminal may use it.
 */
class CrashReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) = AlertPart.get(context).startCrashCountdown(intent.getBooleanExtra("drill", false))
}
