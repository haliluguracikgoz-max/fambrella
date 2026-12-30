package online.fambrella.alert.health

import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import java.time.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue
import online.fambrella.alert.R
import online.fambrella.alert.ui.Glass
import online.fambrella.core.DeviceConfig
import online.fambrella.core.HealthCard
import online.fambrella.core.parseJsonObject
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** What a stranger reads on the locked phone, as data and as pictures in `build/shots/health`. */
@RunWith(RobolectricTestRunner::class)
class HealthTest {
    private val today = LocalDate.parse("2026-12-30")

    private fun card(
        allergies: String = "\"Arı sokması\"",
        conditions: String = "\"Astım\"",
        medicines: String = """{"name":"Antibiyotik","dose":"1 tablet"},{"name":"Magnezyum"}""",
        notes: String? = "Spreyim çantamın ön cebinde",
        contacts: String = """{"name":"Mehmet","phone":"+90 555 000 00 01","relation":"Eşi"},{"name":"Elif","phone":"+90 555 000 00 06","relation":"Kardeşi"}""",
        name: String = "Ayşe",
        birthDate: String? = "1985-05-17",
        blood: String? = "A Rh+",
    ): HealthCard = DeviceConfig.parse(
        parseJsonObject(
            """{"version":1,"healthCard":{"name":"$name","birthDate":${birthDate.json()},"bloodType":${blood.json()},"allergies":[$allergies],
               "conditions":[$conditions],"notes":${notes.json()},"medicines":[$medicines],"contacts":[$contacts]}}""",
        ),
    )!!.healthCard!!

    private fun String?.json() = if (this == null) "null" else "\"$this\""

    private fun page(card: HealthCard = card(), health: Boolean = true, emergency: String = "112") = HealthPage.of(card, emergency, today, health)

    @Test fun `it says what the person has written, and nothing that is missing`() {
        val page = page()!!
        assertEquals(41, page.age)
        assertEquals("A Rh+", page.blood)
        assertEquals(listOf(listOf("Arı sokması"), listOf("Astım"), listOf("Antibiyotik", "Magnezyum")), page.facts.map { it.value })
        val bare = page(card(allergies = "\" \"", conditions = "", medicines = "", notes = " ", birthDate = null, blood = ""))!!
        assertEquals(emptyList(), bare.facts)
        assertNull(bare.age)
        assertNull(bare.blood)
        assertNull(bare.note)
        assertEquals(2, bare.contacts.size)
    }

    @Test fun `an impossible date of birth is left out`() {
        for (date in listOf("17.05.1985", "2027-01-01", "1810-01-01", "2026-12-01")) assertNull(page(card(birthDate = date))!!.age, date)
        assertEquals(40, page(card(birthDate = "1985-12-31"))!!.age)
        assertEquals(41, page(card(birthDate = "1985-12-30"))!!.age)
    }

    @Test fun `a build without health shows the name and whom to call`() {
        val page = page(health = false)!!
        assertEquals("Ayşe", page.name)
        assertEquals(listOf("Mehmet", "Elif"), page.contacts.map { it.name })
        assertTrue(page.age == null && page.blood == null && page.note == null && page.facts.isEmpty())
        assertNull(page(card(contacts = ""), health = false), "nothing that could help")
    }

    @Test fun `no more than three people, and none without a number`() {
        val many = (1..5).joinToString { """{"name":"Kişi $it","phone":"+90 555 000 00 0$it","relation":null}""" }
        assertEquals(listOf("Kişi 1", "Kişi 2", "Kişi 3"), page(card(contacts = many))!!.contacts.map { it.name })
        assertEquals(1, page(card(contacts = """{"name":"Can","phone":""},{"name":"Elif","phone":"+90 555 000 00 06"}"""))!!.contacts.size)
    }

    @Test fun `it speaks to whoever helps`() {
        assertEquals("tr", HelperLanguage.of("TR"))
        assertEquals("de", HelperLanguage.of("AT"))
        assertEquals("ar", HelperLanguage.of("EG"))
        assertEquals("en", HelperLanguage.of("NL"))
        assertEquals("en", HelperLanguage.of(null))
    }

    // How it looks

    private class Touched(override val callsAtOnce: Boolean) : HealthView.Listener {
        val calls = mutableListOf<String>()
        override fun onCall(phone: String) { calls += phone }
        override fun onEmergency() { calls += "emergency" }
    }

    private fun Glass.card(name: String, page: HealthPage, touched: Touched = Touched(true), before: (HealthView) -> Unit = {}): HealthView {
        val view = HealthView(context, look, touched)
        view.insetTop = look.px(28f)
        view.insetBottom = look.px(24f)
        view.show(page)
        hold(view)
        before(view)
        hold(view)
        photograph(view, "health/$name")
        words(view, name)
        val buttons = view.buttons()
        for (button in buttons) assertTrue(button.height >= look.px(48f), "$name: too small to press")
        assertEquals(page.contacts.size + 1, buttons.size)
        assertTrue(buttons.last().let { it.top + (it.parent as View).top + it.height } <= view.height, "$name: outside")
        return view
    }

    private fun HealthView.buttons(): List<View> = (getChildAt(1) as ViewGroup).let { all -> (0 until all.childCount).map(all::getChildAt) }

    @Test fun `as it was drawn`() {
        with(Glass()) { card("card", page()!!) }
        with(Glass("en")) { card("card-en", page(card("\"Bee stings\"", "\"Asthma\"", """{"name":"Antibiotic"},{"name":"Magnesium"}""", "My inhaler is in my bag, front pocket"))!!) }
        with(Glass("de")) { card("card-de", page()!!) }
        with(Glass("fr")) { card("card-fr", page()!!) }
        with(Glass("ar")) {
            val contacts = """{"name":"محمد","phone":"+90 555 000 00 01","relation":"الزوج"},{"name":"","phone":"+90 555 000 00 06"}"""
            card("card-ar", page(card("\"لسع النحل\"", "\"الربو\"", """{"name":"مضاد حيوي"},{"name":"مغنيسيوم"}""", "بخّاخي في الجيب الأمامي لحقيبتي", contacts, "عائشة"))!!)
            card("card-ar-latin", page()!!)
        }
        with(Glass()) {
            card("without-health", page(health = false)!!)
            card("only-people", page(card(allergies = "", conditions = "", medicines = "", notes = null))!!)
        }
    }

    @Test fun `with much on it, with large letters and on a small screen`() {
        val much = card(
            "\"Penisilin\",\"Arı sokması\",\"Yer fıstığı\"", "\"Astım\",\"Tip 1 diyabet\",\"Yüksek tansiyon\"",
            """{"name":"İnsülin glarjin"},{"name":"Salbutamol"},{"name":"Metformin"},{"name":"Amlodipin"}""",
            "Şekerim düşerse önce meyve suyu verin, sonra kızımı arayın. Spreyim çantamın ön cebinde.",
            """{"name":"Mehmet","phone":"+90 555 000 00 01","relation":"Eşi"},{"name":"Elif","phone":"+90 555 000 00 06","relation":"Kardeşi"},{"name":"","phone":"+90 555 000 00 07"}""",
            name = "Fatma Nermin Yıldızoğlu",
        )
        with(Glass()) { card("much", page(much)!!) }
        with(Glass(textScale = 1.3f)) { card("much-large-1.3", page(much)!!) }
        with(Glass(textScale = 2f)) {
            card("card-large-2.0", page()!!)
            card("much-large-2.0", page(much)!!)
        }
        val long = card(
            conditions = "\"Schilddrüsenunterfunktion\"", name = "Büyükanneannem Nermin",
            contacts = """{"name":"Maximilian-Alexander","phone":"+90 555 000 00 01","relation":"Büyük torunu"},{"name":"Elif","phone":"+90 555 000 00 06","relation":"Kızı"}""",
        )
        for (scale in listOf(1f, 1.3f, 2f)) with(Glass(textScale = scale)) { card("card-long-$scale", page(long)!!) }
        with(Glass(width = 320, height = 480)) { card("card-small", page()!!) }
        with(Glass(width = 1280, height = 800)) { card("card-tablet", page()!!) }
    }

    @Test fun `where a touch would call at once, it asks first`() = with(Glass()) {
        val touched = Touched(callsAtOnce = true)
        val view = card("asking", page()!!, touched) { it.buttons()[0].performClick() }
        assertEquals(emptyList(), touched.calls)
        assertEquals("Mehmet aransın mı?", texts(view.buttons()[0]).first().text.toString())
        view.buttons()[0].performClick()
        assertEquals(listOf("+90 555 000 00 01"), touched.calls)
        assertEquals("Mehmet", texts(view.buttons()[0]).first().text.toString())
        view.buttons()[2].performClick()
        assertEquals(listOf("+90 555 000 00 01", "emergency"), touched.calls)

        // The dialler asks, too: no need to ask twice.
        val dialled = Touched(callsAtOnce = false)
        card("card", page()!!, dialled).buttons()[1].performClick()
        assertEquals(listOf("+90 555 000 00 06"), dialled.calls)
    }

    @Test fun `a screen reader hears whole sentences`() = with(Glass()) {
        val view = card("card", page()!!)
        val said = texts(view).mapNotNull { it.contentDescription?.toString() }
        assertEquals(listOf("Ayşe, 41\u00A0yaşında", "Kan grubu A Rh+"), said.take(2))
        assertEquals("Mehmet, Eşi, ${context.getString(R.string.fb_alert_call)}", view.buttons()[0].contentDescription)
        assertEquals("Acil çağrı 112", view.buttons()[2].contentDescription)
    }

    private fun texts(view: View): List<TextView> = when (view) {
        is TextView -> listOf(view)
        is ViewGroup -> (0 until view.childCount).flatMap { texts(view.getChildAt(it)) }
        else -> emptyList()
    }
}
