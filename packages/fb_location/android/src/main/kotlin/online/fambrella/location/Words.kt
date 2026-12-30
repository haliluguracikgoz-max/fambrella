package online.fambrella.location

import android.content.Context

/** The line in the language of [context]. */
internal fun Line.textIn(context: Context): String = when (this) {
    is Line.Shared -> context.resources.getQuantityString(R.plurals.fb_location_shared, people, people)
    is Line.SharedRoughly -> context.resources.getQuantityString(R.plurals.fb_location_shared_roughly, people, people)
    Line.Live -> context.getString(R.string.fb_location_live)
    Line.Recorded -> context.getString(R.string.fb_location_recorded)
    Line.CrashOnly -> context.getString(R.string.fb_location_crash_only)
    Line.SwitchedOff -> context.getString(R.string.fb_location_switched_off)
    Line.NoPermission -> context.getString(R.string.fb_location_no_permission)
    Line.OnlyOpen -> context.getString(R.string.fb_location_only_open)
}
