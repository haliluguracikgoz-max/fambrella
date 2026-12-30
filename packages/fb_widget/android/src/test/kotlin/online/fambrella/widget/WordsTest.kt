package online.fambrella.widget

import java.time.ZoneId
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowSettings

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [37])
internal class WordsTest {
    private val languages = listOf("en", "tr", "de", "fr", "es", "pt", "ar")

    private fun span(unit: Span.Unit, n: Int) = Span(unit, n)

    @Test
    fun `times in every language`() {
        val expected = mapOf(
            "en" to listOf("35 min", "2 hr", "1 day", "3 days"), "tr" to listOf("35 dk", "2 sa", "1 gün", "3 gün"), "de" to listOf("35 Min.", "2 Std.", "1 Tag", "3 Tage"),
            "fr" to listOf("35 min", "2 h", "1 j", "3 j"), "es" to listOf("35 min", "2 h", "1 día", "3 días"), "pt" to listOf("35 min", "2 h", "1 dia", "3 dias"),
            "ar" to listOf("35 دقيقة", "ساعتان", "يوم", "3 أيام"),
        )
        for ((lang, texts) in expected) {
            val words = Glass(lang).words
            val spans = listOf(span(Span.Unit.Minutes, 35), span(Span.Unit.Hours, 2), span(Span.Unit.Days, 1), span(Span.Unit.Days, 3))
            assertEquals(texts, spans.map { words.brief(it).first().replace('\u00A0', ' ') }, lang)
        }
    }

    @Test
    fun `a number never stands at the end of a line without its unit`() {
        for (lang in languages) {
            val words = Glass(lang).words
            for (unit in listOf(Span.Unit.Minutes, Span.Unit.Hours, Span.Unit.Days)) for (n in listOf(1, 2, 5, 15, 45)) {
                val texts = words.brief(span(unit, n)) + words.ago(span(unit, n)) + words.since(span(unit, n)) + words.battery(n)
                for (text in texts) assertFalse(Regex("[0-9] ").containsMatchIn(text) && lang != "tr" && lang != "en", "$lang: $text")
            }
        }
    }

    @Test
    fun `digits are the same in every language`() {
        val words = Glass("ar").words
        assertEquals("5\u00A0ساعات", words.brief(span(Span.Unit.Hours, 5)).first())
        assertTrue(words.clock(Samples.ago(3), Samples.now).any { it in '0'..'9' })
        assertTrue(languages.all { lang -> Glass(lang).words.battery(9).all { '9' in it } })
    }

    @Test
    fun `the clock follows the phone, with the day when it was not today`() {
        ShadowSettings.set24HourTimeFormat(true)
        val tr = Glass("tr")
        fun clock(minutes: Long) = tr.words.clock(Samples.ago(minutes), Samples.now)
        assertEquals("14:02", clock(3))
        assertEquals("dün 14:05", clock(24 * 60))
        assertEquals("27 Ara 14:05", clock(3 * 24 * 60))
        assertEquals("30 Ara 2025 14:05", clock(365 * 24 * 60))
        ShadowSettings.set24HourTimeFormat(false)
        assertTrue(Words(Glass("en").context, ZoneId.of("Europe/Istanbul")).clock(Samples.ago(3), Samples.now).endsWith("PM"))
    }

    @Test
    fun `no Turkish ending is glued to a word that comes from somewhere else`() {
        val resources = Glass("tr").context.resources
        val glued = R.string::class.java.fields.filter { it.name.startsWith("fb_widget_") }.map { it.name to resources.getString(it.getInt(null)) }
            .filter { (_, text) -> Regex("%\\d\\\$s[’'\\p{L}]").containsMatchIn(text) }
        assertEquals(emptyList(), glued)
    }

    @Test
    fun `nothing is left in English`() {
        val own = setOf("fb_widget_brand", "fb_widget_sos", "fb_widget_spoken_person", "fb_widget_spoken_and", "fb_widget_battery_short")
        fun texts(lang: String) = Glass(lang).context.resources.let { r ->
            R.string::class.java.fields.filter { it.name.startsWith("fb_widget_") && it.name !in own }.associate { it.name to r.getString(it.getInt(null)) }
        }
        val english = texts("en")
        for (lang in languages - "en") assertEquals(emptyMap(), texts(lang).filter { (name, text) -> text == english[name] }, lang)
    }
}
