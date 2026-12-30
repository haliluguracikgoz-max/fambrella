package online.fambrella.alert.sms

import java.text.Normalizer

/**
 * The alphabet of SMS. A message in these letters holds 160 of them. One letter from outside shrinks the whole message
 * to 70, and every additional part costs money, takes time and can get lost on its own.
 */
internal object Gsm7 {
    private const val BASIC =
        "@£\$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?" +
            "¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà"

    /** Letters that take the place of two. */
    private const val EXTENDED = "^{}\\[~]|€"

    /** What Unicode does not take apart by itself. Direction marks simply go. */
    private val similar = mapOf(
        'ı' to "i", 'ç' to "c", 'œ' to "oe", 'Œ' to "OE", 'ł' to "l", 'Ł' to "L", 'đ' to "d", 'Đ' to "D", 'ð' to "d",
        'þ' to "th", '’' to "'", '‘' to "'", '‚' to "'", '“' to "\"", '”' to "\"", '„' to "\"", '«' to "\"", '»' to "\"",
        '–' to "-", '—' to "-", '…' to "...", '\t' to " ", '\u00A0' to " ", '\u2009' to " ", '\u202F' to " ",
        '\u200B' to "", '\u200E' to "", '\u200F' to "", '\u2068' to "", '\u2069' to "", '\u00AD' to "",
    )

    private const val SINGLE_7 = 160
    private const val PART_7 = 153
    private const val SINGLE_16 = 70
    private const val PART_16 = 67

    /**
     * The text in letters of the alphabet: "Ayşe'nin çağrısı" becomes "Ayse'nin cagrisi". Null when that is not
     * possible, for example for Arabic.
     */
    fun plain(text: String): String? = buildString {
        for (letter in text) {
            when {
                places(letter) != null -> append(letter)
                letter in similar -> append(similar[letter])
                else -> append(withoutMarks(letter) ?: return null)
            }
        }
    }

    /** The parts in which the text travels. */
    fun split(text: String): List<String> {
        val seven = text.map { places(it) }
        return when {
            null in seven && text.length <= SINGLE_16 -> listOf(text)
            null in seven -> cut(text, PART_16) { 1 }
            seven.sumOf { it ?: 0 } <= SINGLE_7 -> listOf(text)
            else -> cut(text, PART_7) { places(it) ?: 0 }
        }
    }

    private fun cut(text: String, size: Int, places: (Char) -> Int): List<String> {
        val parts = mutableListOf<String>()
        var from = 0
        var used = 0
        text.forEachIndexed { i, letter ->
            // The two halves of a pair, for example of an emoji, stay together.
            val need = if (letter.isHighSurrogate()) 2 else if (letter.isLowSurrogate()) 0 else places(letter)
            if (used + need > size) {
                parts += text.substring(from, i)
                from = i
                used = 0
            }
            used += need
        }
        return parts + text.substring(from)
    }

    private fun withoutMarks(letter: Char): String? =
        Normalizer.normalize(letter.toString(), Normalizer.Form.NFD)
            .filter { Character.getType(it) != Character.NON_SPACING_MARK.toInt() }
            .takeIf { base -> base.isNotEmpty() && base.all { places(it) != null } }

    private fun places(letter: Char): Int? = when (letter) {
        in BASIC -> 1
        in EXTENDED -> 2
        else -> null
    }
}
