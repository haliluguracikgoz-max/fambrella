package online.fambrella.core

import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class EnvelopeTest {
    @Test
    fun `reads what the server sends`() {
        val e = Envelope.parse(
            """{"v":1,"id":"e1","type":"siren.start","familyId":"f1","memberId":"m1","at":"2026-12-30T09:00:00.000Z",
                "expiresAt":"2026-12-30T12:10:00+03:00","priority":"critical",
                "notify":{"channel":"siren","title":"Mehmet seni arıyor","body":"Bak","tag":"siren:s1","link":"/home","sound":"urgent",
                  "face":{"name":"Mehmet","colorIndex":5,"photoUrl":null},
                  "actions":[{"id":"here","label":"Buradayım","kind":"server","token":"t"},
                             {"id":"call","label":"Ara","kind":"dial","phone":"+90 555 000 00 01"},
                             {"id":"map","label":"Harita","kind":"link","link":"/member/m1"}]},
                "data":{"sirenId":"s1","ringSec":60}}""",
        )!!
        assertEquals(Priority.Critical, e.priority)
        assertEquals(Instant.parse("2026-12-30T09:10:00Z"), e.expiresAt)
        assertEquals("siren:s1", e.tag)
        assertEquals(60, e.data.int("ringSec"))
        val notify = e.notify!!
        assertEquals(FbChannel.Siren, notify.channel)
        assertEquals(Notify.Sound.Urgent, notify.sound)
        assertEquals(Face("Mehmet", 5, null), notify.face)
        assertEquals(listOf("here", "call", "map"), notify.actions.map(Action::id))
    }

    @Test
    fun `a newer server never breaks it`() {
        val e = Envelope.parse(
            """{"v":9,"id":"e1","type":"something.new","priority":"apocalyptic","at":"yesterday","expiresAt":7,"extra":[1,{"a":null}],
                "notify":{"channel":"notYetKnown","title":"Yeni","sound":"trumpet","face":{"colorIndex":"blue"},"ongoing":"maybe",
                  "actions":[{"kind":"teleport","label":"?"},"text",null,{"kind":"server","label":"Tamam"},{"kind":"server","label":"Tamam","token":"t"}]},
                "data":[1,2]}""",
        )!!
        // Too loud is better than too quiet.
        assertEquals(Priority.High, e.priority)
        assertNull(e.at)
        assertNull(e.expiresAt)
        assertTrue(e.data.isEmpty())
        val notify = e.notify!!
        assertEquals(FbChannel.Family, notify.channel)
        assertEquals(Notify.Sound.Default, notify.sound)
        assertNull(notify.face)
        assertEquals(listOf("Tamam"), notify.actions.map(Action::label))
    }

    @Test
    fun `without id or type it is none, everything else may be missing`() {
        for (bad in listOf("", "nonsense", "null", "[]", "{}", """{"id":"1"}""", """{"type":"a"}""", """{"id":" ","type":"a"}""", """{"id":{},"type":"a"}""")) {
            assertNull(Envelope.parse(bad), bad)
        }
        val e = assertNotNull(Envelope.parse("""{"id":5,"type":"a"}"""))
        assertEquals("5", e.id)
        assertEquals(Priority.Normal, e.priority)
        assertNull(e.notify)
        assertEquals("5", e.tag)
    }

    @Test
    fun `a notification without any text is none`() {
        assertNull(Envelope.parse("""{"id":"1","type":"a","notify":{"title":" ","body":""}}""")!!.notify)
        assertEquals("Yalnız metin", Envelope.parse("""{"id":"1","type":"a","notify":{"body":"Yalnız metin"}}""")!!.notify!!.body)
    }

    @Test
    fun `there are never more than three buttons`() {
        val actions = (1..5).joinToString { """{"id":"$it","label":"$it","kind":"link","link":"/home"}""" }
        assertEquals(3, Envelope.parse("""{"id":"1","type":"a","notify":{"title":"x","actions":[$actions]}}""")!!.notify!!.actions.size)
    }

    @Test
    fun `nothing personal ends up in a log`() {
        val e = Envelope.parse("""{"id":"1","type":"a","notify":{"title":"Nermin","actions":[{"id":"x","label":"Ara","kind":"dial","phone":"+90 555 000 00 04"}]}}""")!!
        assertEquals("Envelope(a, Normal)", "$e")
        assertEquals("Dial(x)", "${e.notify!!.actions.single()}")
    }
}
