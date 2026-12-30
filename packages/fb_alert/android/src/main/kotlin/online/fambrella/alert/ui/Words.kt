package online.fambrella.alert.ui

import android.content.res.Resources
import android.icu.text.RelativeDateTimeFormatter
import android.icu.text.RelativeDateTimeFormatter.RelativeUnit
import android.icu.util.ULocale
import android.view.View
import java.time.Duration
import java.time.Instant
import online.fambrella.alert.Moment
import online.fambrella.alert.R

private val RIGHT_TO_LEFT = Regex("[\\u0590-\\u08FF\\uFB1D-\\uFDFF\\uFE70-\\uFEFF]")

/** Whether it is written with Arabic or other letters that run from right to left. */
internal fun runsLeft(text: CharSequence): Boolean = RIGHT_TO_LEFT.containsMatchIn(text)

/**
 * A text with names or numbers in it. Each of them keeps its own direction: a Latin name in an Arabic sentence, an Arabic
 * name in a German one, and "+90 555 …", whose groups would otherwise change places.
 */
internal fun Resources.words(id: Int, vararg values: Any): String =
    getString(id, *values.map { if (it is String) isolated(it) else it }.toTypedArray())

/** "2 minutes ago", in the language of these resources. */
internal fun Resources.ago(then: Instant, now: Moment): String {
    val minutes = Duration.ofMillis(now.wallMs - then.toEpochMilli()).toMinutes()
    if (minutes < 1) return getString(R.string.fb_alert_now)
    val (count, unit) = if (minutes < 60) minutes to RelativeUnit.MINUTES else minutes / 60 to RelativeUnit.HOURS
    val locale = ULocale.forLocale(configuration.locales[0])
    val format = RelativeDateTimeFormatter.getInstance(if (locale.language == "ar") locale.setKeywordValue("numbers", "latn") else locale)
    return format.format(count.toDouble(), RelativeDateTimeFormatter.Direction.LAST, unit)
}

/** A name or a number as it stands inside a sentence in the language of these resources. */
internal fun Resources.isolated(text: String): String =
    if (configuration.layoutDirection == View.LAYOUT_DIRECTION_RTL || runsLeft(text)) "\u2068$text\u2069" else text
