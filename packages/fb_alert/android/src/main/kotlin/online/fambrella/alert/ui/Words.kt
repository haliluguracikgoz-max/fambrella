package online.fambrella.alert.ui

import android.content.res.Resources
import android.view.View

private val RIGHT_TO_LEFT = Regex("[\\u0590-\\u08FF\\uFB1D-\\uFDFF\\uFE70-\\uFEFF]")

/** Whether it is written with Arabic or other letters that run from right to left. */
internal fun runsLeft(text: CharSequence): Boolean = RIGHT_TO_LEFT.containsMatchIn(text)

/**
 * A text with names or numbers in it. Each of them keeps its own direction: a Latin name in an Arabic sentence, an Arabic
 * name in a German one, and "+90 555 …", whose groups would otherwise change places.
 */
internal fun Resources.words(id: Int, vararg values: Any): String =
    getString(id, *values.map { if (it is String) isolated(it) else it }.toTypedArray())

/** A name or a number as it stands inside a sentence in the language of these resources. */
internal fun Resources.isolated(text: String): String =
    if (configuration.layoutDirection == View.LAYOUT_DIRECTION_RTL || runsLeft(text)) "\u2068$text\u2069" else text
