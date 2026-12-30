package online.fambrella.alert.emergency

import java.util.Locale
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class EmergencyNumbersTest {
    private fun of(country: String) = EmergencyNumbers.of(country, null, null)

    @Test fun `the countries our languages are spoken in`() {
        for (country in listOf("tr", "de", "at", "ch", "fr", "be", "es", "pt", "it", "nl", "cy", "gr")) assertEquals("112", of(country), country)
        assertEquals("911", of("us"))
        assertEquals("999", of("gb"))
        assertEquals("190", of("br"))
        assertEquals("911", of("mx"))
        assertEquals("999", of("sa"))
        assertEquals("999", of("ae"))
        assertEquals("122", of("eg"))
        assertEquals("000", of("au"))
    }

    @Test fun `the network counts before the SIM card, and that before the language`() {
        assertEquals("911", EmergencyNumbers.of("us", "tr", "tr"))
        assertEquals("999", EmergencyNumbers.of("", "gb", "tr"))
        assertEquals("110", EmergencyNumbers.of(null, "", "JP"))
    }

    @Test fun `unknown is 112`() {
        assertEquals("112", EmergencyNumbers.of(null, null, null))
        assertEquals("112", EmergencyNumbers.of("", "", "419"))
        assertEquals("112", of("zz"))
    }

    @Test fun `a Turkish phone does not turn i into a dotted I`() {
        val before = Locale.getDefault()
        try {
            Locale.setDefault(Locale.forLanguageTag("tr-TR"))
            assertEquals("100", of("il"))
        } finally {
            Locale.setDefault(before)
        }
    }

    @Test fun `every entry is a country and a number`() {
        val countries = Locale.getISOCountries().toSet() + "XK"
        val listed = countries.filter { of(it) != "112" }
        assertTrue(listed.size > 100, "${listed.size}")
        for (country in listed) assertTrue(of(country).matches(Regex("\\d{2,5}")), country)
    }
}
