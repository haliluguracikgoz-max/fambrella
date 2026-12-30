package online.fambrella.widget

import java.time.Duration
import kotlin.test.assertEquals
import kotlin.test.assertIs
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import online.fambrella.widget.Samples.question
import online.fambrella.widget.Samples.sos
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** What the widgets say, on Ayşe's phone in Turkish. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [37])
internal class ScenesTest {
    private val s = Samples
    private val scenes = Glass("tr").scenes

    private fun family(facts: Facts) = scenes.family(facts, Clockwork(facts.now))
    private fun ok(facts: Facts) = scenes.ok(facts, Clockwork(facts.now))

    /** One person as a line: "Nermin: Ev, Pil %9". */
    private fun Person.seen() = "$name: " + listOfNotNull(first, second).joinToString { it.texts.first() }.replace('\u00A0', ' ')
    private fun FamilyScene.seen() = people.map { it.seen() }
    private fun Across?.said() = this?.words?.texts?.first()?.replace('\u00A0', ' ')

    // ---------------------------------------------------------------- the family

    @Test
    fun `trouble comes first, and people at the same place stand together`() {
        val scene = family(s.facts())
        assertEquals(listOf("Nermin: Ev, Pil %9", "Mehmet: İş, 4 sa", "Zeynep: Okul, 5 sa", "Can: Okul, 5 sa"), scene.seen())
        val (nermin, mehmet, zeynep, can) = scene.people
        assertEquals(Person.Sign.LowBattery, nermin.sign)
        assertNull(mehmet.shared)
        assertEquals(zeynep.shared, can.shared)
        assertEquals("Okul", assertNotNull(can.shared).place)
        assertNull(scene.across)
        assertEquals("/member/m-zeynep?family=f-1", zeynep.link)
    }

    @Test
    fun `the order is SOS, question, unreachable, off, low battery, everybody else`() {
        val scene = family(s.facts(s.summary(
            s.mehmet, s.zeynep.with(state = "off", seen = 200), s.can.with(state = "unreachable", seen = 50), s.nermin, s.kemal.with(state = "sos"), s.elif.with(state = "hidden", place = null),
        ) { question(s.mehmet); sos(s.kemal, 3) }))
        assertEquals(listOf("Kemal", "Mehmet", "Can", "Zeynep", "Nermin", "Elif"), scene.people.map { it.name })
    }

    @Test
    fun `since when several people are at one place counts from the last who came`() {
        val scene = family(s.facts(s.summary(s.zeynep.with(since = 340), s.can.with(since = 130))))
        assertEquals("2 sa", assertNotNull(scene.people.first().shared?.since).texts.first().replace('\u00A0', ' '))
    }

    @Test
    fun `it says so when all are together, the person who holds the phone included`() {
        val together = family(s.facts(s.summary(s.mehmet.with(place = "İş"), s.zeynep.with(place = "İş"))))
        assertEquals("Hepiniz birlikte", assertNotNull(together.people.first().shared?.since).texts.first())
        // Mehmet and Zeynep are together, Ayşe is somewhere else.
        val apart = family(s.facts(s.summary(s.mehmet.with(place = "Ev"), s.zeynep.with(place = "Ev"))))
        assertNotEquals("Hepiniz birlikte", assertNotNull(apart.people.first().shared?.since).texts.first())
    }

    @Test
    fun `whoever has just arrived is lit, but not while something is wrong`() {
        fun lit(facts: Facts) = family(facts).people.filter { it.panel == Person.Panel.Lit }.map { it.name }
        val arrived = arrayOf(s.mehmet, s.zeynep.with(since = 8), s.can.with(since = 3), s.nermin)
        assertEquals(listOf("Can"), lit(s.facts(s.summary(*arrived))))
        assertEquals(emptyList(), lit(s.facts(s.summary(*arrived) { sos(s.nermin, 1) })))
        assertEquals(listOf("Mehmet"), lit(s.facts(s.summary(*arrived) { question(s.mehmet) })))
        assertEquals(emptyList(), lit(s.facts(s.summary(*arrived, updated = 40), connected = false, heardMinutesAgo = 40)))
        assertEquals(listOf("Can"), lit(s.facts(s.summary(s.mehmet, s.can.with(since = 9)))))
        assertEquals(emptyList(), lit(s.facts(s.summary(s.mehmet, s.can.with(since = 10)))))
    }

    @Test
    fun `whoever is lit keeps the own words, also beside somebody at the same place`() {
        val scene = family(s.facts(s.summary(s.zeynep, s.can.with(since = 3), s.kemal.with(place = "Okul"))))
        assertEquals(listOf("Zeynep: Okul, 5 sa", "Kemal: Okul, 14 sa", "Can: Okul, az önce"), scene.seen())
        assertNull(scene.people.last().shared)
    }

    @Test
    fun `nobody counts as being with others when their phone has been silent for a while`() {
        val scene = family(s.facts(s.summary(s.zeynep.with(seen = 45), s.can)))
        assertEquals(listOf("Zeynep: Okul, 45 dk önce", "Can: Okul, 5 sa"), scene.seen())
        assertTrue(scene.people.all { it.shared == null })
    }

    @Test
    fun `somebody without a named place is on the map, and a phone that has been silent does not say since when`() {
        val scene = family(s.facts(s.summary(s.mehmet.with(place = null, since = null, seen = 12), s.can.with(seen = 45))))
        assertEquals(listOf("Mehmet: Haritada, 10 dk önce", "Can: Okul, 45 dk önce"), scene.seen())
    }

    @Test
    fun `what is wrong is said in words, with a sign`() {
        val scene = family(s.facts(s.summary(
            s.mehmet.with(state = "unreachable", seen = 52), s.zeynep.with(state = "off", seen = 130), s.can.with(state = "paused", place = null, seen = 100), s.elif.with(state = "hidden", place = null),
        )))
        assertEquals(listOf("Mehmet: Ulaşılamıyor, 50 dk", "Zeynep: Telefon kapalı, 2 sa", "Can: Koruma kapalı, 1 sa", "Elif: Konum kapalı"), scene.seen())
        assertEquals(listOf(Person.Sign.NoSignal, Person.Sign.Off, Person.Sign.Paused, Person.Sign.Hidden), scene.people.map { it.sign })
        assertTrue(scene.people.all { it.dim })
    }

    @Test
    fun `a state that a newer server knows is an ordinary day`() {
        assertEquals("Mehmet: İş, 4 sa", family(s.facts(s.summary(s.mehmet.with(state = "swimming")))).seen().single())
    }

    @Test
    fun `everything is read out in whole words`() {
        assertEquals(listOf("Nermin: Ev, Pil %9", "Mehmet: İş, 4 saattir"), family(s.facts(s.summary(s.mehmet, s.nermin))).people.map { it.spoken.replace('\u00A0', ' ') })
    }

    // ---------------------------------------------------------------- one sentence for everybody

    @Test
    fun `it says from when it is, once that is 15 minutes ago and nobody would tell`() {
        val old = s.summary(s.mehmet, updated = 80)
        assertEquals("12:45 itibarıyla", family(s.facts(old, connected = false, heardMinutesAgo = 80)).across.said())
        assertNull(family(s.facts(old, connected = true, heardMinutesAgo = 80)).across, "nothing has changed for 80 minutes")
        assertNull(family(s.facts(old, connected = false, heardMinutesAgo = 14)).across)
        assertNotNull(family(s.facts(old, connected = false, heardMinutesAgo = 15)).across)
        assertEquals("dün 14:05 itibarıyla", family(s.facts(s.summary(s.mehmet, updated = 24 * 60), connected = false, heardMinutesAgo = 24 * 60)).across.said())
    }

    @Test
    fun `old times do not go on by themselves`() {
        val summary = s.summary(s.mehmet.with(since = 260), updated = 80)
        fun at(minutes: Long) = family(s.facts(summary, connected = false, heardMinutesAgo = 80, now = s.now.plus(Duration.ofMinutes(minutes))))
        assertEquals(at(0), at(47))
    }

    @Test
    fun `nobody signed in, nothing known yet, nobody else, nobody who shares`() {
        val out = family(s.facts(null, signedIn = false))
        assertEquals("Ailen burada görünür", out.across.said())
        assertEquals("Giriş yap", assertIs<Lower.Closed>(out.lower).text)
        assertEquals("Ailen burada görünür", family(s.facts(null)).across.said())
        assertIs<Lower.Everyday>(family(s.facts(null)).lower)
        assertEquals("Aileni davet et", family(s.facts(s.summary())).across.said())
        val hidden = family(s.facts(s.summary(s.mehmet.with(state = "hidden", place = null), s.can.with(state = "hidden", place = null))))
        assertEquals("Konum paylaşımı kapalı", hidden.across.said())
        assertEquals("/sharing?family=f-1", hidden.across?.link)
        assertTrue(hidden.people.all { it.sign == null && it.first == null && !it.dim }, "one sentence says it for all")
    }

    @Test
    fun `a stopped phone names the family and says nothing old about it`() {
        val scene = family(s.facts(s.summary(s.mehmet, s.nermin, s.can) { question(s.mehmet) }, paused = true, connected = false, heardMinutesAgo = 600))
        assertEquals("Koruma kapalı", scene.across.said())
        assertEquals("/protection", scene.across?.link)
        assertTrue(scene.people.all { it.first == null && it.second == null && it.sign == null })
        assertIs<Lower.Everyday>(scene.lower, "I'm OK still works, and a question from before is over")
    }

    // ---------------------------------------------------------------- the licence is over

    @Test
    fun `when the licence is over the family is gone, and the way back and the SOS are there`() {
        val scene = family(s.facts(off = true, press = s.press(Press.State.Waiting)))
        assertEquals(emptyList(), scene.people)
        assertEquals("Fambrella kapalı", scene.across.said())
        assertEquals("Ailen seni göremez", scene.across?.more?.texts?.single())
        assertEquals(Lower.Closed("Yeniden aç", "Kapalı", "/licence", call = null), scene.lower)
        assertEquals(setOf("/licence"), setOf(scene.home, scene.across?.link))
        assertEquals(OkScene(OkFace("Kapalı", OkFace.Mood.Off, "Fambrella kapalı"), null), ok(s.facts(off = true, press = s.press(Press.State.Waiting))))
        assertIs<SosScene.Ready>(scenes.sos(s.facts(off = true)))
    }

    @Test
    fun `where emergencies are closed to whoever is off, both red buttons call the number`() {
        val facts = s.facts(off = true, canCall = false, paused = true)
        val call = assertIs<SosScene.Call>(scenes.sos(facts))
        assertEquals("112 aranır. Ailene haber gitmez.", call.spoken)
        assertEquals(Lower.Closed("Yeniden aç", "Kapalı", "/licence", call), family(facts).lower)
        assertEquals("Fambrella kapalı", family(facts).across.said())
    }

    @Test
    fun `nobody reads "off" while an SOS runs, their own or somebody else's`() {
        val own = family(s.facts(off = true, ownSos = OwnAlarm("s-1", sending = false)))
        assertEquals("Fambrella", own.across.said())
        assertNull(own.across?.more)
        assertEquals(Lower.OwnSos("SOS açık", null), own.lower)
        assertEquals("SOS açık", scenes.sos(s.facts(off = true, ownSos = OwnAlarm("s-1", sending = false))).spoken)

        val called = family(s.facts(off = true, calls = s.calls(s.zeynep, 3)))
        assertNull(called.across)
        assertEquals("Zeynep: SOS, 14:02", called.seen().single())
        assertEquals(Person.Panel.Alarm, called.people.single().panel)
        assertEquals("/sos/s-m-zeynep?family=f-1", called.people.single().link)
        assertEquals("Yeniden aç", assertIs<Lower.Closed>(called.lower).text)
        assertEquals(called.seen(), family(s.facts(off = true, calls = s.calls(s.zeynep, 3), ownSos = OwnAlarm("s-1", sending = false))).seen())
    }

    @Test
    fun `somebody else whose app is off is pale, with the sign of a pause, and in words of their own`() {
        val scene = family(s.facts(s.summary(s.mehmet, s.can.with(state = "paused", place = null, battery = null, seen = 60 * 50, off = true))))
        val can = scene.people.last()
        assertEquals("Can: Fambrella kapalı, 2 gün", can.seen())
        assertEquals("Can: Fambrella kapalı, 2 gündür", can.spoken.replace('\u00A0', ' '))
        assertEquals(Person.Sign.Paused, can.sign)
        assertTrue(can.dim)
    }

    // ---------------------------------------------------------------- questions and presses

    @Test
    fun `a question lights whoever asks and changes the buttons`() {
        val scene = family(s.facts(s.summary(s.zeynep, s.mehmet, s.nermin) { question(s.mehmet) }))
        val asker = scene.people.first()
        assertEquals("Mehmet: Nasılsın?", asker.seen())
        assertEquals(Person.Panel.Lit, asker.panel)
        assertTrue(asker.calls)
        assertEquals(Lower.Asked(Question("ok-1", "help-1", "c-1")), scene.lower)
        assertEquals("Mehmet: Nasılsın?", ok(s.facts(s.summary(s.mehmet) { question(s.mehmet) })).question?.asks)
    }

    @Test
    fun `a question of the app itself is asked by nobody`() {
        val scene = family(s.facts(s.summary(s.mehmet, s.zeynep) { question(null) }))
        assertTrue(scene.people.none { it.panel == Person.Panel.Lit })
        assertEquals("Nasılsın?", scene.across.said())
        assertEquals("/checkins/c-1?family=f-1", scene.across?.link)
        assertEquals("Nasılsın?", ok(s.facts(s.summary(s.mehmet) { question(null) })).question?.asks)
    }

    @Test
    fun `a question is gone while it is answered and once it is, and comes back when that failed`() {
        val summary = s.summary(s.mehmet) { question(s.mehmet) }
        fun lower(press: Press? = null, answered: Set<String> = emptySet()) = family(s.facts(summary, press = press, answered = answered)).lower
        assertIs<Lower.Asked>(lower())
        for (state in listOf(Press.State.Sending, Press.State.Waiting, Press.State.Sent)) assertIs<Lower.Everyday>(lower(s.press(state)), "$state")
        assertIs<Lower.Everyday>(lower(s.press(Press.State.Waiting, secondsAgo = 9_000)), "the answer is on its way, however long that takes")
        assertIs<Lower.Everyday>(lower(answered = setOf("c-1")))
        assertIs<Lower.Asked>(lower(answered = setOf("c-0")))
        assertIs<Lower.Everyday>(lower(s.press(Press.State.Failed, secondsAgo = 1)), "first it says that it failed")
        assertIs<Lower.Asked>(lower(s.press(Press.State.Failed, secondsAgo = 5)))
    }

    @Test
    fun `the button says what became of a press, and forgets it after a while`() {
        fun face(press: Press?) = ok(s.facts(press = press)).face
        assertEquals(OkFace("İyiyim", OkFace.Mood.Idle), face(null))
        assertEquals(OkFace("Gönderiliyor", OkFace.Mood.Busy), face(s.press(Press.State.Sending)))
        assertEquals(OkFace("Gönderildi", OkFace.Mood.Done), face(s.press(Press.State.Sent)))
        assertEquals(OkFace("Ailene haber verildi", OkFace.Mood.Done), face(s.press(Press.State.Sent, message = "Ailene haber verildi")))
        assertEquals(OkFace.Mood.Idle, face(s.press(Press.State.Sent, secondsAgo = 4)).mood)
        assertEquals(OkFace("Bağlantı bekleniyor", OkFace.Mood.Waiting), face(s.press(Press.State.Waiting, secondsAgo = 90_000)))
        assertEquals(OkFace("Gönderilemedi", OkFace.Mood.Failed), face(s.press(Press.State.Failed, secondsAgo = 600)))
        assertEquals(OkFace.Mood.Idle, face(s.press(Press.State.Failed, secondsAgo = 3_600)).mood)
        assertEquals(OkFace("Giriş yap", OkFace.Mood.SignIn), ok(s.facts(null, signedIn = false)).face)
    }

    // ---------------------------------------------------------------- SOS

    @Test
    fun `an SOS stands first, red and with the minute it began`() {
        val scene = family(s.facts(s.summary(s.mehmet, s.zeynep.with(state = "sos"), s.nermin) { sos(s.zeynep, 3) }))
        val zeynep = scene.people.first()
        assertEquals("Zeynep: SOS, 14:02", zeynep.seen())
        assertEquals(Person.Panel.Alarm, zeynep.panel)
        assertEquals("/sos/s-m-zeynep?family=f-1", zeynep.link)
        assertIs<Lower.Everyday>(scene.lower)
    }

    @Test
    fun `an SOS of somebody who is not in the list is not lost`() {
        val scene = family(s.facts(s.summary(s.mehmet) { sos(s.elif, 1) }))
        assertEquals(listOf("Elif", "Mehmet"), scene.people.map { it.name })
        assertEquals("Elif", family(s.facts(s.summary { sos(s.elif, 1) })).people.single().name)
    }

    @Test
    fun `the own SOS takes the place of the buttons, also when it runs on the watch`() {
        val here = family(s.facts(ownSos = OwnAlarm("s-1", sending = true)))
        assertEquals(Lower.OwnSos("SOS gönderiliyor", link = null), here.lower, "the page above the lock screen")
        val elsewhere = s.facts(s.summary(s.mehmet) { sos(s.ayse, 2) })
        assertEquals(Lower.OwnSos("SOS açık", "/sos/s-m-ayse?family=f-1"), family(elsewhere).lower, "this phone only knows it from the server")
        assertEquals(listOf("Mehmet"), family(elsewhere).people.map { it.name })
        assertEquals("/sos/s-m-ayse?family=f-1", assertIs<SosScene.Running>(scenes.sos(elsewhere)).link)
    }

    @Test
    fun `without anybody signed in both red buttons call, and say that nobody will be told`() {
        val call = assertIs<SosScene.Call>(scenes.sos(s.facts(null, signedIn = false)))
        assertEquals("112", call.number)
        assertEquals("112 aranır. Ailene haber gitmez.", call.spoken)
        assertEquals(call, assertIs<Lower.Closed>(family(s.facts(null, signedIn = false)).lower).call)
        assertIs<SosScene.Ready>(scenes.sos(s.facts()))
    }

    @Test
    fun `nothing gives away a silent SOS, whoever it belongs to`() {
        val moments = listOf(
            "an ordinary day" to { a: Samples.Member -> arrayOf(s.mehmet, a, s.can, s.nermin) },
            "alone" to { a: Samples.Member -> arrayOf(a) },
            "all at one place" to { a: Samples.Member -> arrayOf(s.can, a) },
            "just arrived" to { a: Samples.Member -> arrayOf(a.with(since = 2), s.mehmet) },
        )
        for ((what, people) in moments) {
            val before = s.facts(s.summary(*people(s.zeynep)))
            val during = s.facts(s.summary(*people(s.zeynep.with(state = "sos"))) { sos(s.zeynep, 1, kind = "silent") })
            assertEquals(family(before), family(during), what)
            assertEquals(ok(before), ok(during), what)
            assertEquals(scenes.sos(before), scenes.sos(during), what)
            // The state alone, as for somebody who may not know about it.
            assertEquals(family(before), family(s.facts(s.summary(*people(s.zeynep.with(state = "sos"))))), what)
        }
        // The own one, started on another device of the same person.
        val before = s.facts()
        val during = s.facts(s.summary(s.mehmet, s.zeynep, s.can, s.nermin) { sos(s.ayse, 1, kind = "silent") })
        assertEquals(family(before), family(during))
        assertEquals(scenes.sos(before), scenes.sos(during))
    }

    // ---------------------------------------------------------------- time

    @Test
    fun `a scene stays right until the moment it names, and changes then`() {
        val summary = s.summary(s.mehmet, s.zeynep.with(since = 12), s.can.with(since = 7), s.nermin.with(state = "unreachable", seen = 52), s.elif.with(seen = 28))
        val samples = listOf(
            s.facts(), s.facts(summary), s.facts(s.summary(s.kemal)), s.facts(summary, connected = false, heardMinutesAgo = 9),
            s.facts(press = s.press(Press.State.Sent, secondsAgo = 2)), s.facts(press = s.press(Press.State.Failed, secondsAgo = 2)),
        )
        for (facts in samples) {
            var now = facts.now
            repeat(12) {
                fun at(moment: java.time.Instant) = Facts(true, false, true, false, facts.summary, emptyList(), facts.connected, facts.heardAt, null, facts.press, emptySet(), "112", moment)
                val clock = Clockwork(now)
                val scene = scenes.family(at(now), clock)
                val next = clock.next ?: return@repeat
                assertTrue(next > now)
                assertEquals(scene, family(at(next.minusMillis(1))), "nothing changes before ${Duration.between(now, next)}")
                now = next
            }
        }
    }
}
