package online.fambrella.alert.own

import android.graphics.Bitmap
import android.os.SystemClock
import android.view.View
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import online.fambrella.alert.Moment
import online.fambrella.alert.card.Samples
import online.fambrella.alert.sos.SosRecord
import online.fambrella.alert.sos.SosRecord.Person
import online.fambrella.alert.sos.SosRecord.Sms
import online.fambrella.alert.sos.SosSetup
import online.fambrella.alert.ui.FaceView
import online.fambrella.alert.ui.Glass
import online.fambrella.core.Face
import online.fambrella.core.Reach
import online.fambrella.core.SmsRecipient
import online.fambrella.core.SosEnd
import online.fambrella.core.SosKind
import online.fambrella.core.SummaryMember
import org.junit.Before
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** The screen of an own SOS in all its states, in `build/shots`, and that everything on it can be read and pressed. */
@RunWith(RobolectricTestRunner::class)
class SosShotsTest {
    private val now get() = Samples.now(SystemClock.elapsedRealtime())

    /** The clock of a phone that has just started would not know what was a minute ago. */
    @Before fun later() = SystemClock.sleep(1_000_000)

    private fun setup(members: List<SummaryMember> = Samples.members) = SosSetup(
        myName = "Zeynep",
        loudRecipients = members.map { SmsRecipient(it.name, it.phone ?: "+90 555 000 00 09") },
        members = members.map { SosSetup.Member(it.memberId, it.name, it.phone) },
    )

    private fun around(
        members: List<SummaryMember> = Samples.members,
        online: Boolean = true,
        radioOff: Boolean = false,
        byHand: List<Sms> = emptyList(),
    ) = SosPages.Around(now, setup(members), members, "112", online, radioOff, byHand)

    /** Nobody in the family, [count] emergency contacts. */
    private fun outside(count: Int, direct: Boolean = true) = SosPages.Around(
        now, SosSetup(myName = "Zeynep", loudRecipients = List(count) { SmsRecipient(listOf("Selin", "Kemal", "Nermin")[it], "+90 555 000 00 0${it + 1}") }), emptyList(), "112", online = true, direct = direct,
    )

    private fun record(ageSec: Int, people: List<Person> = emptyList(), sms: List<Sms> = emptyList(), accepted: Boolean = people.isNotEmpty()) = SosRecord(
        id = "s", kind = SosKind.Sos, askedAt = Instant.ofEpochMilli(now.wallMs - ageSec * 1000L), began = now + -ageSec * 1000L,
        name = "Zeynep", people = people, sms = sms, accepted = (now + -ageSec * 1000L + 400).takeIf { accepted },
    )

    private fun person(id: String, reach: Reach) = Samples.members.first { it.memberId == "m-$id" }.let { Person(it.memberId, it.name, it.phone, reach) }

    private fun sms(id: String, state: Sms.State): Sms =
        Samples.members.first { it.memberId == "m-$id" }.let { Sms(it.phone ?: "+90 555 000 00 09", it.name, it.memberId, Sms.What.Loud, state, now) }

    /** The picture of the design: one is coming, two have seen it, one phone has it, one got a message. */
    private val onTheWay
        get() = record(
            84,
            listOf(person("ayse", Reach.Coming), person("mehmet", Reach.Seen), person("can", Reach.Reached), person("nermin", Reach.Seen), person("kemal", Reach.Unreached)),
            listOf(sms("kemal", Sms.State.Sent)),
        )

    private val noInternet
        get() = record(
            19, sms = listOf(sms("ayse", Sms.State.Sent), sms("mehmet", Sms.State.Sent), sms("can", Sms.State.Sending), sms("nermin", Sms.State.Sending), sms("kemal", Sms.State.Waiting)),
        )

    private object Nobody : SosPageView.Listener {
        override fun onButton(does: SosPage.Does) = Unit
        override fun onCall(phone: String) = Unit
        override fun photo(face: Face, sizePx: Int, use: (Bitmap) -> Unit) = Unit
        override fun onHeld() = Unit
        override fun onEarly() = Unit
        override fun onTap() = Unit
    }

    private fun Glass.page(name: String, touch: String? = null, make: SosPages.() -> SosPage): SosPageView {
        val pages = SosPages(context)
        val view = SosPageView(context, look, pages::told, Nobody)
        view.insetTop = look.px(28f)
        view.insetBottom = look.px(24f)
        view.show(pages.make())
        hold(view)
        if (touch != null) {
            faces(view).first { it.contentDescription.startsWith(touch) }.performClick()
            hold(view)
        }
        photograph(view, "own/$name")
        // The faces lean on the disc and on each other.
        check(view, name) { it is FaceView || it is DiscView || it.javaClass.simpleName == "MoreView" }
        return view
    }

    private fun children(view: SosPageView) = (0 until view.childCount).map(view::getChildAt)
    private fun faces(view: SosPageView) = children(view).filterIsInstance<FaceView>()

    @Test fun `the button and the running SOS, light and dark`() {
        for (dark in listOf(false, true)) with(Glass(dark = dark)) {
            val end = if (dark) "-dark" else ""
            page("rest$end") { rest(around(), 2000) }
            page("running$end") { running(onTheWay, around()) }
            page("running-sms$end") { running(noInternet, around(online = false)) }
            page("over$end") { over(ended(SosEnd.Safe), around()) }
        }
    }

    @Test fun `the first phone that rings is not the whole family yet`() {
        fun reached(vararg ids: String) = record(8, Samples.members.map { person(it.memberId.removePrefix("m-"), if (it.memberId in ids) Reach.Reached else Reach.Unreached) })
        val all = Samples.members.map { it.memberId }
        for ((lang, one, more) in listOf(
            Triple("tr", "%s: telefonu çalıyor", "Ailene ulaştı"), Triple("en", "%s’s phone is ringing", null), Triple("de", "Bei %s klingelt das Telefon", null),
            Triple("fr", "Ça sonne chez %s", null), Triple("es", "El teléfono de %s está sonando", null), Triple("pt", "O telefone de %s está tocando", null),
        )) with(Glass(lang)) {
            val name = Samples.members.first().name
            assertEquals(one.format(name), SosPages(context).running(reached(all[0]), around()).title)
            if (more != null) assertEquals(more, SosPages(context).running(reached(all[0], all[1]), around()).title)
        }
        with(Glass()) { page("one-rings") { running(reached(all[0]), around()) } }
        with(Glass("ar")) { page("one-rings-ar") { running(reached(all[0]), around()) } }
        with(Glass("fr", textScale = 1.3f)) { page("one-rings-fr-large") { running(reached(all[0]), around()) } }
    }

    @Test fun `an old coming is not said as if it were new`() {
        fun comes(ago: Long) = onTheWay.let { r ->
            r.copy(people = r.people.map { if (it.reach == Reach.Coming) it.copy(comingAt = Instant.ofEpochMilli(now.wallMs - ago * 1000)) else it })
        }
        fun line(lang: String, ago: Long) = SosPages(Glass(lang).context).running(comes(ago), around()).line
        assertEquals("3\u00A0kişi gördü", line("tr", 100))
        assertEquals("12 dakika önce yola çıktı", line("tr", 730))
        assertEquals("Set off 12 minutes ago", line("en", 730))
        assertEquals("Aufgebrochen vor 12 Minuten", line("de", 730))
        assertEquals("Départ il y a 12 minutes", line("fr", 730))
        assertEquals("Salió hace 12 minutos", line("es", 730))
        assertEquals("Saiu há 12 minutos", line("pt", 730))
        assertEquals("بدأ التحرّك قبل 12 دقيقة", line("ar", 730)?.replace(Regex("[\u200e\u200f\u2068\u2069]"), ""))
        with(Glass()) {
            val ayse = SosPages(context).running(comes(730), around()).people.first { it.state == SosPage.Person.State.Coming }
            assertEquals("Ayşe: Geliyor · 12 dakika önce yola çıktı", SosPages(context).told(ayse))
            page("coming-long-ago") { running(comes(730), around()) }
        }
    }

    private fun ended(reason: SosEnd, confirmed: Boolean = true) = onTheWay.copy(ending = SosRecord.Ending(reason, Instant.EPOCH, now, confirmed, told = true))

    @Test fun `every other state`() = with(Glass()) {
        page("early") { rest(around(), 2000, early = true) }
        page("ask") { ask(around(), 2000) }
        page("nobody-signed-in") { nobody("112") }
        page("off") { off("112") }
        val rest = page("rest") { rest(around(), 2000) }
        page("alone") { rest(SosPages.Around(now, SosSetup("Zeynep"), emptyList(), "112", true), 2000) }
        val running = listOf(
            page("sending") { running(record(2), around()) },
            page("offline") { running(record(4), around(online = false)) },
            page("reached") { running(record(12, listOf(person("ayse", Reach.Reached), person("mehmet", Reach.Reached))), around()) },
            page("seen") { running(record(30, listOf(person("ayse", Reach.Seen), person("mehmet", Reach.Reached))), around()) },
            page("texted") { running(noInternet.let { r -> r.copy(sms = r.sms.map { it.copy(state = Sms.State.Sent) }) }, around(online = false)) },
            page("nobody-reached") { running(record(26, sms = listOf(sms("ayse", Sms.State.Waiting))), around(online = false)) },
            page("airplane") { running(record(11), around(online = false, radioOff = true)) },
            page("touched", touch = "Mehmet") { running(onTheWay, around()) },
            page("running") { running(onTheWay, around()) },
        )
        // Whatever there is to say, the eye stays on the faces and the time, and nothing slips away under the finger.
        assertEquals(1, (running + rest).map { view -> children(view).first { it is DiscView }.top }.toSet().size)
        page("by-hand") { running(record(11, sms = listOf(sms("ayse", Sms.State.Waiting))), around(online = false, byHand = listOf(sms("ayse", Sms.State.Waiting)))) }
        page("over-mistake") { over(ended(SosEnd.Mistake), around()) }
        page("over-offline") { over(ended(SosEnd.Safe), around(online = false)) }
        page("over-by-others") { over(ended(SosEnd.Safe, confirmed = false), around()) }
        page("over-before-anybody-knew") { over(record(3).copy(ending = SosRecord.Ending(SosEnd.Mistake, Instant.EPOCH, now, true, told = true)), around()) }
        Unit
    }

    @Test fun `in every language`() {
        for (lang in listOf("en", "fr", "de", "es", "pt", "ar")) with(Glass(lang)) {
            page("rest-$lang") { rest(around(), 2000) }
            page("off-$lang") { off("112") }
            page("running-$lang") { running(onTheWay, around()) }
            page("running-sms-$lang") { running(noInternet, around(online = false)) }
            page("by-hand-$lang") { running(record(11, sms = listOf(sms("ayse", Sms.State.Waiting))), around(online = false, byHand = listOf(sms("ayse", Sms.State.Waiting)))) }
            page("over-offline-$lang") { over(ended(SosEnd.Safe), around(online = false)) }
            page("by-hand-again-$lang") { byHandAgain() }
            page("over-by-hand-$lang") { overByHand(3) }
        }
    }

    private fun byHand(count: Int, what: Sms.What = Sms.What.Loud, opened: Int = 0) =
        listOf("Selin", "Kemal", "Ayşe", "Can").take(count).mapIndexed { i, name -> Sms("+90 555 000 00 1$i", name, null, what, Sms.State.Waiting, now, opened = opened) }

    private fun SosPages.byHandAgain() = byHand(1, opened = 1).let { running(record(43, sms = it), around(emptyList(), online = false, byHand = it)) }

    private fun SosPages.overByHand(count: Int, opened: Int = 0, members: List<SummaryMember> = emptyList()) = byHand(count, Sms.What.Clear, opened).let {
        over(record(60, sms = it).copy(ending = SosRecord.Ending(SosEnd.Safe, Instant.EPOCH, now, confirmed = true, told = true)), around(members, byHand = it))
    }

    @Test fun `a message that was only opened is still ready, and there is a way back to it`() = with(Glass()) {
        val pages = SosPages(context)
        val offline = "İnternet yok, denemeye devam ediyoruz"
        val again = "SMS gitmediyse yeniden aç"
        page("by-hand-again") { byHandAgain() }
        pages.byHandAgain().let {
            assertEquals(listOf("SMS hazır", offline, again), listOf(it.title, it.line, it.note))
            assertEquals(listOf("SMS gönder: Selin", "Acil çağrı 112", "Güvendeyim"), it.buttons.map { button -> button.label })
        }
        // The next one has not been opened yet, so there is nothing to repeat.
        val two = byHand(2).let { (selin, kemal) -> listOf(kemal, selin.copy(opened = 1)) }
        pages.running(record(43, sms = two), around(emptyList(), online = false, byHand = two)).let {
            assertEquals("SMS gönder: Kemal", it.buttons[0].label)
            assertNull(it.note)
        }
    }

    @Test fun `whoever may have got a message by hand can be told by hand that all is well`() = with(Glass()) {
        val pages = SosPages(context)
        page("over-by-hand") { overByHand(1) }
        page("over-by-hand-three") { overByHand(3, opened = 1) }
        // Alone in the family, so nobody in it is told anything.
        pages.overByHand(1).let {
            assertEquals("SOS bitti" to null, it.title to it.line)
            assertEquals(listOf("Haber ver: Selin", "Yanlışlıkla bastım", "Kapat"), it.buttons.map { button -> button.label })
            assertNull(it.note)
        }
        assertEquals("SMS gitmediyse yeniden aç", pages.overByHand(1, opened = 1).note)
        // The server has never heard of it, so it tells nobody either.
        assertEquals("SOS bitti" to null, pages.overByHand(1, members = Samples.members).let { it.title to it.line })
        // Only so many fit, and those who were not opened yet come first.
        val four = byHand(4, Sms.What.Clear).mapIndexed { i, sms -> if (i == 0) sms.copy(opened = 1) else sms }
        val over = record(60, sms = four).copy(ending = SosRecord.Ending(SosEnd.Safe, Instant.EPOCH, now, confirmed = true, told = true))
        assertEquals(
            listOf("Kemal", "Ayşe", "Can").map { "Haber ver: $it" },
            pages.over(over, around(emptyList(), byHand = four.sortedBy { it.opened })).buttons.take(3).map { it.label },
        )
        // With somebody in the family it is as it was; alone nobody reads that a family was told.
        val alone = ended(SosEnd.Safe).copy(alone = true, people = emptyList())
        assertEquals("Ailene güvende olduğunu haber verdik", pages.over(ended(SosEnd.Safe), around()).title)
        for (page in listOf(pages.over(alone, around(emptyList())), pages.over(alone, around(emptyList(), online = false)))) assertEquals("SOS bitti" to null, page.title to page.line)
    }

    @Test fun `nobody in the family, so nobody reads that the family gets the position`() {
        with(Glass()) {
            val pages = SosPages(context)
            assertEquals("Konumun ailene gider", pages.rest(around(), 2000).line)
            assertEquals("Acil durum kişine SMS gider", pages.rest(outside(1), 2000).line)
            assertEquals("2 acil durum kişine SMS gider", pages.rest(outside(2), 2000).line)
            assertEquals("SMS hazırlarız, sen gönderirsin", pages.rest(outside(2, direct = false), 2000).line)
            assertEquals("Acil numarayı ara", pages.rest(outside(0), 2000).line)
            page("rest-outside") { rest(outside(2), 2000) }
            page("rest-outside-by-hand") { rest(outside(2, direct = false), 2000) }
        }
    }

    @Test fun `with large letters, on a small screen and with a large family`() {
        for (scale in listOf(1.3f, 2f)) with(Glass("de", textScale = scale)) {
            page("rest-large-$scale") { rest(around(), 2000) }
            page("off-large-$scale") { off("112") }
            page("running-large-$scale") { running(onTheWay, around()) }
            page("touched-large-$scale", touch = "Kemal") { running(onTheWay, around()) }
            page("by-hand-again-large-$scale") { byHandAgain() }
            page("over-by-hand-large-$scale") { overByHand(3, opened = 1) }
        }
        with(Glass(width = 320, height = 480)) {
            page("rest-small") { rest(around(), 2000) }
            page("off-small") { off("112") }
            page("running-small") { running(onTheWay, around()) }
            page("over-by-hand-small") { overByHand(3, opened = 1) }
        }
        val many = Samples.members + (1..7).map { i -> member("x$i", listOf("Zehra", "Ali", "Elif", "Oya", "Umut", "Derya", "Ömer")[i - 1], i) }
        with(Glass()) {
            assertEquals(8, faces(page("rest-many") { rest(around(many), 2000) }).size)
            page("running-many") { running(onTheWay, around(many)) }
            // An answer is never hidden behind the last circle.
            val answers = record(30, listOf(Person("m-x6", "Derya", null, Reach.Coming), Person("m-x7", "Ömer", null, Reach.Seen), person("ayse", Reach.Reached)))
            val shown = faces(page("running-many-answers") { running(answers, around(many)) }).map { it.contentDescription.toString().substringBefore(':') }
            assertEquals(listOf("Ayşe", "Mehmet", "Can", "Nermin", "Kemal", "Zehra", "Ömer", "Derya"), shown)
        }
        with(Glass(width = 1280, height = 800)) { page("running-tablet") { running(onTheWay, around()) } }
    }

    private fun member(id: String, name: String, color: Int) = SummaryMember("m-$id", name, color, null, "ok", null, null, null, null, null)

    @Test fun `an open page tells how its SOS has ended, one that comes later has the button`() {
        val story = SosStory()
        val over = ended(SosEnd.Safe)
        assertNull(story.running(over))
        assertNull(story.end, "over before this page came")
        assertEquals(onTheWay.id, story.running(onTheWay)?.id)
        assertNull(story.running(over))
        assertEquals(SosEnd.Safe, story.end?.ending?.reason)
        story.running(null)
        assertEquals(SosEnd.Safe, story.end?.ending?.reason, "also when the phone has forgotten it")
        story.forget()
        assertNull(story.running(over))
        assertNull(story.end, "opened once more")
        story.tells(over.id)
        assertNull(story.running(over))
        assertEquals(SosEnd.Safe, story.end?.ending?.reason, "ended in the app, and opened to tell it")
        story.running(onTheWay.copy(id = "next"))
        assertNull(story.end)
        assertNull(story.running(onTheWay.copy(id = "quiet", kind = SosKind.Silent)), "a silent one is never shown")
    }

    @Test fun `the title is the best news`() = with(Glass()) {
        val pages = SosPages(context)
        fun String.plain() = replace('\u00A0', ' ')
        fun title(r: SosRecord, around: SosPages.Around = around()) = pages.running(r, around).let { it.title.plain() to it.line?.plain() }
        assertEquals("Ayşe geliyor" to "3 kişi gördü", title(onTheWay))
        assertEquals("2 kişi geliyor" to null, title(record(30, listOf(person("ayse", Reach.Coming), person("can", Reach.Coming)))))
        assertEquals("Ayşe gördü" to null, title(record(30, listOf(person("ayse", Reach.Seen), person("can", Reach.Reached)))))
        assertEquals("Ayşe: telefonu çalıyor" to null, title(record(30, listOf(person("ayse", Reach.Reached)))))
        assertEquals("Henüz kimseye ulaşılamadı" to "Acil numarayı ara", title(record(21, listOf(person("ayse", Reach.Unreached)))))
        assertEquals("Gönderiliyor" to null, title(record(19)))
        assertEquals("SMS gitti" to null, title(record(40, listOf(person("ayse", Reach.Unreached)), listOf(sms("ayse", Sms.State.Sent)))))
        // Airplane mode is what has to be said until a message has gone out all the same.
        assertEquals("Uçak modu açık" to "Kapatınca SOS gider", title(record(40), around(online = false, radioOff = true)))
        assertEquals("Kemal: SMS gönderildi", pages.running(onTheWay, around()).note)
        assertNull(pages.running(record(30, listOf(person("ayse", Reach.Reached))), around()).note)
    }

    @Test fun `the time begins when the person asked for help`() = with(Glass()) {
        val r = record(0).copy(askedAt = Instant.ofEpochMilli(now.wallMs - 95_000))
        val disc = SosPages(context).running(r, around()).disc as SosPage.Disc.Runs
        assertEquals(95L, (now.elapsedMs - disc.sinceMs) / 1000)
    }
}
