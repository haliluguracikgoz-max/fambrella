package online.fambrella.widget

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Bundle
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import online.fambrella.core.FbCore

/**
 * What Android calls when a widget is new, has another size or has to be drawn after a restart. The names of the
 * three classes must never change: the widgets on the home screens of everybody are tied to them.
 */
sealed class FbWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = work(context) { draw(ids.asList()) }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) = work(context) { draw() }
}

/** The family under its umbrella, with "I'm OK" and "SOS". */
class FbFamilyWidget : FbWidgetProvider()

/** One round button that opens the hold screen. */
class FbSosWidget : FbWidgetProvider()

/** One round button that says "I'm OK". */
class FbOkWidget : FbWidgetProvider()

/** A press on a button that needs no screen: "I'm OK", or the answer to a question. */
class FbPressReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val answer = intent.getStringExtra(CHECKIN)?.let { Answer(it, intent.getStringExtra(TOKEN), intent.getBooleanExtra(HELP, false)) }
        work(context) { press(answer) }
    }

    internal companion object {
        const val CHECKIN = "checkin"
        const val TOKEN = "token"
        const val HELP = "help"
    }
}

/** Keeps the process alive for a [job] of a few seconds, the longest that Android allows. */
private fun BroadcastReceiver.work(context: Context, job: suspend HomeScreen.() -> Unit) {
    val core = FbCore.get(context)
    val home = WidgetPart.start(context, core)
    core.service.wake("widget")
    val pending = goAsync()
    core.scope.launch {
        try {
            withTimeoutOrNull(9_500) { home.job() }
        } finally {
            pending.finish()
        }
    }
}
