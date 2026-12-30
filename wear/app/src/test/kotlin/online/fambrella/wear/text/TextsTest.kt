package online.fambrella.wear.text

import java.io.File
import javax.xml.parsers.DocumentBuilderFactory
import org.junit.Assert.assertEquals
import org.junit.Test
import org.w3c.dom.Element

/** The seven text files: nothing missing, nothing extra, every number and name in place, no "not" torn from its word. */
class TextsTest {
    /** Text by name. A plural has one entry per quantity: `since_hours#one`. */
    private class Texts(lang: String) {
        val all: Map<String, String>
        val quantities: Map<String, Set<String>>

        init {
            val file = File("src/main/res/values${if (lang == "en") "" else "-$lang"}/strings.xml")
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
    private val translations = listOf("tr", "fr", "de", "es", "pt", "ar").associateWith(::Texts)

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
