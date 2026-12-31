package online.fambrella.wear.text

import java.io.File
import javax.xml.parsers.DocumentBuilderFactory
import org.junit.Assert.assertEquals
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.w3c.dom.Element

/** The seven text files: nothing missing, nothing extra, every number and name in place, no "not" torn from its word. */
class TextsTest {
    /** Text by name. A plural has one entry per quantity: `since_hours#one`. */
    private class Texts(lang: String, res: File = File("src/main/res")) {
        val all: Map<String, String>
        val quantities: Map<String, Set<String>>

        init {
            val file = File(res, "values${if (lang == "en") "" else "-$lang"}/strings.xml")
            val root = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(file).documentElement
            val texts = linkedMapOf<String, String>()
            val plurals = linkedMapOf<String, Set<String>>()
            for (e in root.elements()) {
                val name = e.getAttribute("name")
                if (e.tagName == "string") {
                    if (e.getAttribute("translatable") != "false") texts[name] = e.textContent
                } else {
                    val items = e.elements().associate { it.getAttribute("quantity") to it.textContent }
                    plurals[name] = items.keys
                    items.forEach { (quantity, text) -> texts["$name#$quantity"] = text }
                }
            }
            all = texts.mapValues { (_, text) -> text.replace("\\u00A0", "\u00A0").replace("\\u00AD", "\u00AD") }
            quantities = plurals
        }

        private fun Element.elements() = (0 until childNodes.length).map(childNodes::item).filterIsInstance<Element>()
    }

    private val english = Texts("en")
    private val translations = listOf("tr", "fr", "de", "es", "pt", "ar").associateWith { Texts(it) }

    private fun String.base() = substringBefore('#')

    @Test
    fun `every language has every text`() {
        for ((lang, texts) in translations) {
            assertEquals(lang, english.all.keys.map { it.base() }.distinct(), texts.all.keys.map { it.base() }.distinct())
        }
    }

    @Test
    fun `plurals have the forms their language counts with`() {
        val forms = mapOf(
            "en" to setOf("one", "other"), "tr" to setOf("one", "other"), "de" to setOf("one", "other"),
            "fr" to setOf("one", "many", "other"), "es" to setOf("one", "many", "other"), "pt" to setOf("one", "many", "other"),
            "ar" to setOf("zero", "one", "two", "few", "many", "other"),
        )
        for ((lang, texts) in translations + ("en" to english)) {
            for ((name, found) in texts.quantities) assertEquals("$lang $name", forms[lang], found)
        }
    }

    /** "1 saattir" may drop its number in a language that has a word for one or two hours, but may never invent one. */
    @Test
    fun `names and numbers are kept`() {
        val slot = Regex("%\\d\\$[sd]")
        fun String.slots() = slot.findAll(this).map { it.value }.toSet()
        for ((lang, texts) in translations) for ((key, text) in texts.all) {
            val name = key.base()
            val wanted = (english.all[name] ?: english.all.getValue("$name#other")).slots()
            val exempt = key.substringAfter('#', "") in setOf("zero", "one", "two")
            if (exempt) assertEquals("$lang $key", emptySet<String>(), text.slots() - wanted)
            else assertEquals("$lang $key", wanted, text.slots())
        }
    }

    /** Both often tell of the same event in the same second. The phone's texts are in `fb_alert`. */
    @Test
    fun `the watch says it in the words of the phone`() {
        val same = mapOf(
            "alert_siren" to "siren_title", "alert_sos" to "sos_title", "alert_silent_title" to "silent_title",
            "alert_sos_silent" to "silent_line", "alert_timer" to "due_title", "im_here" to "here", "im_coming" to "coming",
            "done_coming" to "coming_told", "done_answered" to "told", "ok" to "ok", "help" to "help", "im_safe" to "safe",
            "by_mistake" to "mistake", "sos_silent" to "tile_silent", "reach_coming" to "state_coming", "reach_seen" to "state_seen",
            "reach_reached" to "state_reached", "reach_sms" to "state_texted", "reach_unreached" to "state_unreached",
        )
        // Only here it is another one: "Ayşe: Angekommen" next to "Mehmet: Kommt" would read as if Ayşe were there already.
        // And in Portuguese the phone still says that the family knows. "Avisamos" is on its way there from the branch l-pt.
        val apart = mapOf("de" to setOf("reach_reached"), "pt" to setOf("done_coming"))
        fun String.plain() = replace("\\'", "’").replace(Regex("\\\\u20[0-9a-f]{2}|[\u00AD\u200F]"), "").replace('\u00A0', ' ').trim()
        val packages = mapOf(
            "alert" to same,
            // That Fambrella is off also stands on the phone's own widget, and in its answer to an SOS that reaches nobody.
            "widget" to mapOf("closed_title" to "closed", "closed_short" to "closed_short", "closed_unseen" to "unseen"),
            "wear" to mapOf("no_sos" to "no_sos"),
        )
        for ((name, pairs) in packages) {
            val phone = File("../../packages/fb_$name/android/src/main/res")
            assumeTrue(phone.exists())
            for ((lang, texts) in translations + ("en" to english)) {
                val theirs = Texts(lang, phone).all
                for ((ours, their) in pairs - apart[lang].orEmpty()) {
                    assertEquals("$lang $ours", theirs.getValue("fb_${name}_$their").plain(), texts.all.getValue(ours).plain())
                }
            }
        }
    }

    @Test
    fun `typographic marks only`() {
        for ((lang, texts) in translations + ("en" to english)) for ((key, text) in texts.all) {
            assertEquals("$lang $key", null, Regex("[\"']|\\.\\.\\.| {2}|^ | $").find(text)?.value)
        }
    }

    /** On a narrow round screen "SOS not sent" can fall apart into "SOS not" and "sent", and a glance reads the opposite. */
    @Test
    fun `a negation stays on the line of its word`() {
        val torn = mapOf(
            "en" to Regex("(?i)(\\bnot|\\bno|\\bnever|n’t) \\w"),
            "tr" to Regex(" (değil|yok)\\b"),
            // French denies after the verb, so there "pas" belongs to the word before it as well.
            "fr" to Regex("(?i)\\b(non|aucun|aucune|sans|jamais) \\p{L}|(?<!\u00A0)\\bpas \\p{L}"),
            "de" to Regex("(?i)\\b(nicht|kein|keine|keinen|nie) \\p{L}"),
            "es" to Regex("(?i)\\b(no|sin|nunca) \\p{L}"),
            "pt" to Regex("(?i)\\b(não|sem|nunca) \\p{L}"),
            "ar" to Regex("(^|[ «])(لا|لم|لن|غير|ليس|دون) \\p{L}"),
        )
        val found = (translations + ("en" to english)).flatMap { (lang, texts) ->
            texts.all.filter { (_, text) -> torn.getValue(lang).containsMatchIn(text) }.map { (key, text) -> "$lang $key: $text" }
        }
        assertEquals(emptyList<String>(), found)
    }
}
