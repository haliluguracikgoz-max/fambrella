package online.fambrella.widget

import android.content.Context
import android.content.res.Resources
import android.text.format.DateFormat
import androidx.annotation.PluralsRes
import androidx.annotation.StringRes
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.DecimalStyle
import java.util.Locale

/** The texts of the widgets in the language of the app. [context] is already in that language. */
internal class Words(context: Context, private val zone: ZoneId = ZoneId.systemDefault()) {
    private val resources: Resources = context.resources
    val locale: Locale = resources.configuration.locales[0]
    private val hours24 = DateFormat.is24HourFormat(context)

    fun text(@StringRes id: Int, vararg args: Any): String = resources.getString(id, *args)

    /** A text that depends on a number. The number itself always has Western digits, also in Arabic. */
    fun count(@PluralsRes id: Int, n: Int): String = resources.getQuantityString(id, n, n.toString())

    /** How long something has been going on, to be read out: "5 saattir". */
    fun since(span: Span): String = when (span.unit) {
        Span.Unit.Now -> text(R.string.fb_widget_now)
        Span.Unit.Minutes -> count(R.plurals.fb_widget_since_minutes, span.n)
        Span.Unit.Hours -> count(R.plurals.fb_widget_since_hours, span.n)
        Span.Unit.Days -> count(R.plurals.fb_widget_since_days, span.n)
    }

    /** The same for the eye: "5 sa". The better words first, then those with fewer letters. */
    fun brief(span: Span): List<String> = when (span.unit) {
        Span.Unit.Now -> listOf(text(R.string.fb_widget_now), text(R.string.fb_widget_now_short))
        Span.Unit.Minutes -> listOf(count(R.plurals.fb_widget_minutes, span.n))
        Span.Unit.Hours -> listOf(count(R.plurals.fb_widget_hours, span.n))
        Span.Unit.Days -> listOf(count(R.plurals.fb_widget_days, span.n))
    }

    /** How long ago something was: "45 dk önce". */
    fun ago(span: Span): String = when (span.unit) {
        Span.Unit.Now -> text(R.string.fb_widget_now)
        Span.Unit.Minutes -> count(R.plurals.fb_widget_minutes_ago, span.n)
        Span.Unit.Hours -> count(R.plurals.fb_widget_hours_ago, span.n)
        Span.Unit.Days -> count(R.plurals.fb_widget_days_ago, span.n)
    }

    /** The charge of a battery: "Pil %9", then "%9". */
    fun battery(pct: Int): List<String> =
        listOf(text(R.string.fb_widget_battery, pct.toString()), text(R.string.fb_widget_battery_short, pct.toString()))

    /** From when the whole picture is: "14:05 itibarıyla". */
    fun asOf(at: Instant, now: Instant): String = text(R.string.fb_widget_as_of, clock(at, now))

    /** A moment: "14:05", with the day when it was not today. */
    fun clock(at: Instant, now: Instant): String {
        val then = at.atZone(zone)
        val today = now.atZone(zone).toLocalDate()
        val time = then.format(pattern(if (hours24) "Hm" else "hm"))
        return when (then.toLocalDate()) {
            today -> time
            today.minusDays(1) -> text(R.string.fb_widget_yesterday, time)
            else -> then.format(pattern(if (sameYear(then.toLocalDate(), today)) "dMMM" else "dMMMy")) + " " + time
        }
    }

    private fun sameYear(a: LocalDate, b: LocalDate) = a.year == b.year

    private fun pattern(skeleton: String): DateTimeFormatter =
        DateTimeFormatter.ofPattern(DateFormat.getBestDateTimePattern(locale, skeleton), locale).withDecimalStyle(DecimalStyle.STANDARD)
}
