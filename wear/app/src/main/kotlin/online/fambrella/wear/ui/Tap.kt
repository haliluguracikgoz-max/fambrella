package online.fambrella.wear.ui

import android.content.Context
import android.content.Intent
import java.util.UUID

/**
 * What a tap on the tile asks for. The tile sends nothing itself: the system does not say whether it draws the tile because
 * of a tap or by itself, and an "İyiyim" that nobody pressed is worse than one that has to be pressed again. So every tap
 * opens the app, and opening it is the touch.
 *
 * Every app on the watch can open ours. None of them may speak for the wearer, so a tap carries a key that only our own tile
 * knows.
 */
enum class Tap {
    /** "İyiyim", to the family or to whoever has asked. */
    OK,

    /** Fambrella on the phone. */
    OPEN,

    /** The store on the phone. */
    INSTALL,

    /** The emergency number, where an SOS would reach nobody. */
    CALL;

    companion object {
        const val WHAT = "tap"
        const val KEY = "key"

        /** The same for as long as the app is installed. */
        fun key(context: Context): String {
            val prefs = context.getSharedPreferences("tile", Context.MODE_PRIVATE)
            return prefs.getString(KEY, null) ?: UUID.randomUUID().toString().also { prefs.edit().putString(KEY, it).apply() }
        }

        /** Null when this is no tap, or an old one that comes back with the recent apps. */
        fun of(context: Context, intent: Intent): Tap? {
            if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return null
            val what = intent.getStringExtra(WHAT) ?: return null
            return if (intent.getStringExtra(KEY) == key(context)) entries.find { it.name == what } else null
        }

        fun intent(context: Context, tap: Tap): Intent =
            Intent(context, MainActivity::class.java).putExtra(WHAT, tap.name).putExtra(KEY, key(context))
    }
}
