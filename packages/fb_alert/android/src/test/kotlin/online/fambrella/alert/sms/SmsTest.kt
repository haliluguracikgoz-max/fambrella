package online.fambrella.alert.sms

import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import online.fambrella.alert.ui.Glass
import online.fambrella.core.LocPoint
import online.fambrella.core.SosEnd
import online.fambrella.core.SosKind
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** What an SMS says, in every language, and that it costs as few parts as it can. */
@RunWith(RobolectricTestRunner::class)
class SmsTest {
    private val asked = Instant.parse("2026-12-30T18:41:00Z")
    private val here = LocPoint(at = asked, lat = 41.0422, lng = 29.0083, accuracy = 12f, source = "sos")
    private val zone = ZoneId.of("Europe/Istanbul")

    private fun words(lang: String) =
        SmsWords.of(Glass(lang).context).copy(clock = DateTimeFormatter.ofPattern("HH:mm", Locale.forLanguageTag(lang)))

    private fun texts(lang: String) = SmsText(words(lang), zone)

    @Test fun `the first line says what it is, the second who and what to do, then comes where`() {
        assertEquals(
            "SOS, 21:41\nAyse Yilmaz yardim istiyor. Hemen ara.\nKonumu: https://maps.google.com/?q=41.04220,29.00830\nFambrella",
            texts("tr").alarm(SosKind.Sos, "Ayşe Yılmaz", asked, here, null, asked),
        )
        assertEquals(
            "Sessiz SOS, 21:41\nAyse yardim istiyor. Arama, mesaj atma.\nSon konumu (21:01): https://maps.google.com/?q=41.04220,29.00830\nFambrella",
            texts("tr").alarm(SosKind.Silent, "Ayşe", asked, here.copy(at = asked.minusSeconds(2400)), null, asked),
        )
        assertEquals(
            "SOS, 21:41\nMehmet kaza gecirmis olabilir. Hemen ara.\nKonumu bilinmiyor.\nFambrella",
            texts("tr").alarm(SosKind.Crash, "Mehmet", asked, null, null, asked),
        )
    }

    @Test fun `it fits into one message in the Latin alphabet and into two in Arabic`() {
        for (lang in listOf("tr", "en", "fr", "de", "es", "pt", "ar")) {
            val texts = texts(lang)
            val most = if (lang == "ar") 2 else 1
            for (kind in SosKind.entries) for (point in listOf(here, null)) {
                val parts = Gsm7.split(texts.alarm(kind, if (lang == "ar") "نرمين يلماز" else "Nermin Yılmaz", asked, point, null, asked))
                assertTrue(parts.size <= most, "$lang $kind: ${parts.size} parts, ${parts.joinToString("").length} letters")
            }
            for (end in SosEnd.entries) for (confirmed in listOf(true, false)) {
                assertTrue(Gsm7.split(texts.over(end, confirmed, "Nermin", asked)).size <= most, "$lang over")
            }
        }
    }

    @Test fun `a note costs one more part and no more`() {
        val short = texts("tr").alarm(SosKind.Sos, "Ayşe", asked, here, "Okulun arkasındayım", asked)
        assertTrue("Not: Okulun arkasindayim" in short)
        val long = texts("tr").alarm(SosKind.Sos, "Ayşe", asked, here, "Kapının önünde iki kişi bekliyor ".repeat(20), asked)
        assertEquals(2, Gsm7.split(long).size)
        assertTrue("Not: Kapinin önünde iki kisi bekliyor" in long && "..." in long)
    }

    @Test fun `only the person can say that all is well`() {
        assertEquals("Ayse güvende. SOS bitti (21:41).\nFambrella", texts("tr").over(SosEnd.Safe, true, "Ayşe", asked))
        assertTrue("henüz söylemedi" in texts("tr").over(SosEnd.Safe, false, "Ayşe", asked))
        assertTrue("yanlislikla" in texts("tr").over(SosEnd.Mistake, true, "Ayşe", asked))
    }

    @Test fun `no placeholder is left in any language`() {
        for (lang in listOf("tr", "en", "fr", "de", "es", "pt", "ar")) {
            val all = SosKind.entries.map { texts(lang).alarm(it, "Can", asked, here.copy(at = asked.minusSeconds(900)), "Not", asked) } +
                texts(lang).alarm(SosKind.Sos, "Can", asked, here, null, asked) +
                SosEnd.entries.flatMap { end -> listOf(true, false).map { texts(lang).over(end, it, "Can", asked) } }
            for (text in all) {
                assertFalse('{' in text || '}' in text, "$lang: $text")
                assertTrue("Can" in text, "$lang: $text")
            }
        }
    }

    @Test fun `letters from outside the alphabet of SMS are replaced, or the whole text stays as it is`() {
        assertEquals("Ayse'nin cagrisi: \"gel\" - simdi...", Gsm7.plain("Ayşe’nin çağrısı: “gel” – şimdi…"))
        assertEquals("Größe, él, à, ñ", Gsm7.plain("Größe, él, à, ñ"))
        assertNull(Gsm7.plain("نداء"))
        assertNull(Gsm7.plain("Gel 🙏"))
    }

    @Test fun `parts are cut as the network cuts them`() {
        assertEquals(1, Gsm7.split("a".repeat(160)).size)
        assertEquals(listOf(153, 8), Gsm7.split("a".repeat(161)).map { it.length })
        // The euro sign takes two places.
        assertEquals(2, Gsm7.split("a".repeat(159) + "€").size)
        assertEquals(1, Gsm7.split("ş".repeat(70)).size)
        assertEquals(listOf(67, 4), Gsm7.split("ş".repeat(71)).map { it.length })
        val hands = Gsm7.split("🙏".repeat(40))
        assertEquals("🙏".repeat(40), hands.joinToString(""))
        assertTrue(hands.all { it.length % 2 == 0 })
    }

    @Test fun `a number is the same however it is written`() {
        assertEquals(Phones.key("+90 555 000 00 01"), Phones.key("0555 000 00 01"))
        assertEquals("+905550000001", Phones.dialable("+90 555 000 00 01"))
        assertEquals("05550000001", Phones.dialable("(0555) 000-00-01"))
        assertFalse(Phones.usable("  "))
        assertFalse(Phones.usable(null))
        assertTrue(Phones.usable("112"))
    }
}
