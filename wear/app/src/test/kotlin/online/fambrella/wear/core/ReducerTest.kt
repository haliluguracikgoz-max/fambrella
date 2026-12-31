package online.fambrella.wear.core

import online.fambrella.watchlink.EndReason
import online.fambrella.watchlink.Member
import online.fambrella.watchlink.Reach
import online.fambrella.watchlink.Sos
import online.fambrella.watchlink.SosKind
import online.fambrella.watchlink.SosPerson
import online.fambrella.watchlink.SosStart
import online.fambrella.watchlink.SosState
import online.fambrella.watchlink.WatchLink
import online.fambrella.watchlink.helpSosId
import online.fambrella.watchlink.toIso
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ReducerTest {
    private val startSos = Event.StartSos(SosKind.SOS)
    private val startSilent = Event.StartSos(SosKind.SILENT)
    private val safe = Event.EndSos(EndReason.SAFE)

    // ---- İyiyim, Nasılsın? and the other small things ----

    @Test fun `İyiyim reaches the family`() {
        val watch = Watch().on(Event.SayOk)
        assertEquals(WatchLink.OK, watch.sent.single().path)
        assertTrue(watch.state.isBusy { it == Ask.SayOk })
        watch.answer()
        assertEquals(NoticeKind.OK_SENT, watch.state.notice?.kind)
        assertEquals(listOf(Feel.DONE), watch.felt)
        assertFalse(watch.state.isBusy { true })
        assertNull(watch.pass(3_000).state.notice)
    }

    @Test fun `a second tap changes nothing`() {
        val watch = Watch().on(Event.SayOk).on(Event.SayOk).on(Event.SayOk)
        assertEquals(1, watch.sent.size)
        watch.answer().on(Event.SayOk)
        assertEquals(2, watch.sent.size)
    }

    @Test fun `without a phone the wearer hears it at once`() {
        val watch = Watch(Phone.AWAY).on(Event.SayOk)
        assertEquals(NoticeKind.NO_PHONE, watch.state.notice?.kind)
        assertEquals(listOf(Feel.FAILED), watch.felt)
        assertTrue(watch.state.requests.isEmpty())
    }

    @Test fun `a phone that says nothing is given eight seconds`() {
        val watch = Watch().on(Event.SayOk).pass(ANSWER_WITHIN - 1)
        assertNull(watch.state.notice)
        watch.pass(1)
        assertEquals(NoticeKind.NO_ANSWER, watch.state.notice?.kind)
        assertEquals(1, watch.sent.size) // and is not asked again behind the wearer's back
        assertNotNull(watch.answer().state.notice) // an answer that comes too late changes nothing
        assertEquals(NoticeKind.NO_ANSWER, watch.state.notice?.kind)
    }

    @Test fun `the phone may give a reason`() {
        val watch = Watch().on(Event.AskHowAreYou("m-ayse"))
        assertEquals("m-ayse", watch.sent.single()["memberId"])
        watch.answer(ok = false, message = "Ayşe soru almayı kapattı.")
        assertEquals(Notice(NoticeKind.FAILED, watch.now, "Ayşe soru almayı kapattı."), watch.state.notice)
    }

    @Test fun `two people can be asked at the same time`() {
        val watch = Watch().on(Event.AskHowAreYou("a")).on(Event.AskHowAreYou("b")).on(Event.AskHowAreYou("a"))
        assertEquals(listOf("a", "b"), watch.sent.map { it["memberId"] })
        assertNotEquals(watch.sent[0].requestId, watch.sent[1].requestId)
    }

    @Test fun `calling and opening are told apart`() {
        val watch = Watch().on(Event.Open("tel:+905550000001")).answer()
        assertEquals("tel:+905550000001", watch.sent.single()["link"])
        assertEquals(NoticeKind.CALL_READY, watch.state.notice?.kind)
        watch.on(Event.Open("fambrella://member/m-ayse")).answer()
        assertEquals(NoticeKind.OPENED, watch.state.notice?.kind)
    }

    @Test fun `every touch says when it was, and what the watch does by itself says nothing of the kind`() {
        val watch = Watch()
        fun touched() = watch.sent.last()["touchedAt"].also { watch.answer().pass(5_000) }
        fun at(time: Long) = time.toIso()
        assertEquals(at(watch.now), watch.on(Event.SayOk).run { touched() })
        assertEquals("a new press has a new time", at(watch.now), watch.on(Event.SayOk).run { touched() })
        assertEquals(at(watch.now), watch.on(Event.AskHowAreYou("m-ayse")).run { touched() })
        assertEquals(at(watch.now), watch.on(Event.Open("fambrella://home")).run { touched() })
        assertEquals(at(watch.now), watch.summary(question = watch.question()).on(Event.AnswerQuestion(help = false)).run { touched() })
        assertEquals(at(watch.now), watch.siren().on(Event.AnswerAlert(watch.state.alerts.single().key)).run { touched() })
        assertEquals(WatchLink.SIREN_ANSWER, watch.sent.last().path)
        watch.sosFrom().on(Event.AlertSeen("sos:s-9"))
        assertEquals("tok-seen", watch.sent.last()["token"])
        assertFalse("a sleeve can do that as well", "touchedAt" in watch.sent.last())
        assertEquals(at(watch.now), watch.on(Event.AnswerAlert("sos:s-9")).run { touched() })
        watch.on(Event.Refresh)
        assertEquals(WatchLink.REFRESH, watch.sent.last().path)
        assertFalse("touchedAt" in watch.sent.last())
    }

    // ---- what the phone says itself ----

    @Test fun `with a sentence of the phone nothing is claimed`() {
        val later = "Telefonunun interneti yok. Bağlanınca gönderilecek."
        val watch = Watch().on(Event.SayOk).answer(message = later)
        val notice = watch.state.notice!!
        assertEquals(later, notice.message)
        assertTrue(notice.good)
        assertFalse("perhaps nobody knows of it yet", notice.told)
        assertNotNull("and there is time to read it", watch.pass(NOTICE_LONG - 1).state.notice)
        assertNull(watch.pass(1).state.notice)
        assertTrue(Watch().on(Event.SayOk).answer().state.notice!!.told)
    }

    @Test fun `whoever is on the way keeps reading what the phone said to it`() {
        val watch = Watch().sosFrom().on(Event.AnswerAlert("sos:s-9")).answer(message = "Bağlanınca gönderilecek.")
        assertTrue(watch.state.alerts.single().coming)
        assertEquals("Bağlanınca gönderilecek.", watch.state.alerts.single().note)
        assertNull(Watch().sosFrom().on(Event.AnswerAlert("sos:s-9")).answer().state.alerts.single().note)
    }

    // ---- the licence is over ----

    @Test fun `off, nothing of the family is left, and nothing sounds as if somebody watched`() {
        val watch = Watch()
        watch.summary(question = watch.question(), members = reachable).off()
        assertTrue(watch.state.off)
        assertFalse(watch.state.signedOut)
        assertNull(watch.state.family)
        assertNull(watch.state.question)
        assertNull(watch.state.concern)
        watch.on(Event.SayOk).on(Event.AskHowAreYou("m-ayse"))
        assertTrue("neither would arrive", watch.sent.isEmpty())
        watch.summary()
        assertFalse(watch.state.off)
        assertNotNull(watch.state.family)
    }

    @Test fun `off, the alarms of others still arrive and are answered`() {
        val watch = Watch().summary(sos = emptyList()).sosFrom().off()
        assertEquals("the phone says nothing of others then, so that proves nothing", AlertKind.SOS, watch.state.alerts.single().kind)
        assertEquals("+905550000001", watch.state.alerts.single().phone)
        assertNotNull(watch.state.concern)
        watch.on(Event.AnswerAlert("sos:s-9")).answer()
        assertTrue(watch.state.alerts.single().coming)
        assertEquals(AlertKind.SIREN, watch.siren().state.ringing(watch.now)?.kind)
        watch.sosOver()
        assertTrue(watch.state.alerts.any { it.kind == AlertKind.SOS_OVER })
    }

    @Test fun `off, one's own SOS goes out as ever`() {
        val watch = Watch().off().on(startSos).answer()
        val id = watch.sent.single()["id"]
        assertEquals(WatchLink.SOS_START, watch.sent.single().path)
        watch.off(mySos = watch.mine(id, state = SosState.SENT)).pass(60_001)
        assertEquals(SosState.SENT, watch.state.openEmergency?.state)
        watch.off(alarms = false, mySos = watch.mine(id))
        assertNotNull("one that runs goes on", watch.state.openEmergency)
        watch.on(safe).answer()
        assertEquals(WatchLink.SOS_END, watch.sent.last().path)
    }

    @Test fun `where an SOS reaches nobody none begins, and the number stands there instead`() {
        for (kind in listOf(startSos, startSilent)) {
            val watch = Watch().off(alarms = false).on(kind)
            assertFalse(watch.state.sosWorks)
            assertNull("the watch must not wait for something that never comes", watch.state.emergency)
            assertTrue(watch.sent.isEmpty())
            assertEquals(Notice(NoticeKind.NO_SOS, watch.now, number = "112"), watch.state.notice)
            assertFalse(watch.state.notice!!.good)
            assertEquals(if (kind == startSilent) emptyList<Feel>() else listOf(Feel.FAILED), watch.felt)
            assertNotNull(watch.pass(NOTICE_LONG - 1).state.notice)
        }
    }

    @Test fun `an SOS that the phone refuses because nobody is there to hear it does not go on trying`() {
        for (kind in listOf(startSos, startSilent)) {
            val told = Watch().off().on(kind).answer(ok = false, message = "SOS çalışmaz.").off(alarms = false)
            val known = Watch().off().on(kind).also { it.phone = Phone.CONNECTED }.off(alarms = false).answer(ok = false)
            for (watch in listOf(told, known)) {
                assertNull(watch.state.emergency)
                assertEquals(NoticeKind.NO_SOS, watch.state.notice?.kind)
                assertEquals(kind == startSilent, Feel.FAILED !in watch.felt)
                val attempts = watch.sent.size
                watch.pass(3_600_000)
                assertEquals(attempts, watch.sent.size)
                assertEquals("and the watch hears the others again", 1, watch.siren("e-2").state.alerts.size)
            }
        }
    }

    @Test fun `a refusal alone does not end an SOS`() {
        val watch = Watch().off().on(startSos).answer(ok = false).off()
        assertNotNull(watch.state.openEmergency)
        assertTrue(watch.pass(60_000).sent.size > 1)
    }

    @Test fun `a lost Yardım lazım where nobody hears an SOS says whom to call`() {
        val watch = Watch()
        watch.summary(question = watch.question()).on(Event.AnswerQuestion(help = true)).off(alarms = false).pass(ANSWER_WITHIN)
        assertNull(watch.state.emergency)
        assertEquals(NoticeKind.NO_SOS, watch.state.notice?.kind)
    }

    @Test fun `somebody who calls in secret is not named where a glance reaches`() {
        val running = listOf(Sos("s-9", "m-ayse", "Ayşe", SosKind.SILENT, Watch().now.toIso()))
        val watch = Watch().sosFrom(kind = "silent").summary(sos = running)
        assertNull(watch.state.concern)
        assertEquals("but on the page, where nobody else looks", "m-ayse", watch.state.worry?.memberId)
        watch.summary()
        assertEquals(AlertKind.SOS_CLOSED, watch.state.alerts.single().kind)
        assertNull("its end is as secret", watch.state.concern)
        assertEquals("m-ayse", Watch().sosFrom().state.concern?.memberId)
    }

    @Test fun `refreshing never bothers the wearer`() {
        val watch = Watch().on(Event.Refresh).pass(60_000).on(Event.Refresh).answer(ok = false)
        assertNull(watch.state.notice)
        assertTrue(watch.felt.isEmpty())
    }

    // ---- the open question ----

    @Test fun `an answered question does not come back`() {
        val watch = Watch()
        val question = watch.question()
        watch.summary(question = question)
        assertEquals(question, watch.state.question)
        watch.on(Event.AnswerQuestion(help = false)).answer()
        assertEquals("ok-c-1", watch.sent.single()["token"])
        assertNull(watch.state.question)
        watch.summary(question = question) // written before the answer arrived
        assertNull(watch.state.question)
        watch.summary(question = watch.question("c-2"))
        assertEquals("c-2", watch.state.question?.checkinId)
    }

    @Test fun `Yardım lazım sends the other token`() {
        val watch = Watch()
        watch.summary(question = watch.question()).on(Event.AnswerQuestion(help = true)).answer()
        assertEquals("help-c-1", watch.sent.single()["token"])
        assertEquals(NoticeKind.HELP_SENT, watch.state.notice?.kind)
        assertNotNull(watch.pass(5_000).state.notice) // it offers an SOS, so it stays a little
        assertNull(watch.pass(5_000).state.notice)
    }

    @Test fun `a Yardım lazım that cannot leave the watch becomes an SOS`() {
        val watch = Watch()
        watch.summary(question = watch.question()).phoneIs(Phone.AWAY).on(Event.AnswerQuestion(help = true))
        assertEquals(helpSosId("help-c-1"), watch.state.emergency?.id)
        assertEquals(SosKind.SOS, watch.state.emergency?.kind)
        assertEquals(SosStage.WAITING_FOR_PHONE, watch.state.stage())
        assertEquals(listOf(Feel.SOS_STARTED), watch.felt)
        assertNull(watch.state.notice)
        assertNull(watch.state.question)
        watch.phoneIs(Phone.CONNECTED)
        assertEquals(WatchLink.SOS_START, watch.sent.last().path)
        assertEquals(helpSosId("help-c-1"), watch.sent.last()["id"])
        watch.answer().on(safe).answer()
        assertNull("the SOS was the answer: nobody is asked again", watch.state.question)
    }

    @Test fun `an İyiyim that gets lost never becomes an SOS`() {
        val watch = Watch()
        watch.summary(question = watch.question()).phoneIs(Phone.AWAY).on(Event.AnswerQuestion(help = false))
        assertNull(watch.state.emergency)
        assertEquals(NoticeKind.NO_PHONE, watch.state.notice?.kind)
        assertNotNull("the question is still open", watch.state.question)
        watch.phoneIs(Phone.CONNECTED).on(Event.AnswerQuestion(help = false)).pass(ANSWER_WITHIN)
        assertNull(watch.state.emergency)
        assertEquals(NoticeKind.NO_ANSWER, watch.state.notice?.kind)
    }

    @Test fun `a Yardım lazım without an answer becomes an SOS after eight seconds`() {
        val watch = Watch()
        watch.summary(question = watch.question()).on(Event.AnswerQuestion(help = true)).pass(ANSWER_WITHIN - 1)
        assertNull(watch.state.emergency)
        assertEquals("not even a sleeping app may miss it", watch.now + 1, Reducer.nextDuty(watch.state))
        watch.pass(1)
        assertEquals(helpSosId("help-c-1"), watch.state.emergency?.id)
        val answer = watch.sent.first()
        watch.answer(to = answer) // the phone had it after all: the SOS has the id the server expects
        assertEquals(helpSosId("help-c-1"), watch.state.emergency?.id)
    }

    @Test fun `a Yardım lazım that is refused becomes an SOS, from the alert too`() {
        val watch = Watch().checkin()
        watch.on(Event.AnswerAlert("checkin:c-1", help = true)).answer(ok = false, message = "Süresi doldu.")
        assertEquals(helpSosId("help-c-1"), watch.state.emergency?.id)
        assertTrue(watch.state.alerts.isEmpty())
        val other = Watch().checkin().on(Event.AnswerAlert("checkin:c-1")).answer(ok = false)
        assertNull("İyiyim never does", other.state.emergency)
    }

    @Test fun `a button of the server that calls for help is not lost either`() {
        fun refused(button: String) = Watch().critical("""{"id":"$button","label":"…","kind":"server","token":"tok-button"}""").run {
            on(Event.AnswerAlert(state.alerts.single().key, action = button)).answer(ok = false)
        }
        assertEquals(helpSosId("tok-button"), refused("help").state.emergency?.id)
        assertNull("no other button does", refused("settle").state.emergency)
    }

    @Test fun `a Yardım lazım never turns a silent SOS into a loud one`() {
        val watch = Watch().on(startSilent).answer()
        watch.summary(question = watch.question()).phoneIs(Phone.AWAY).on(Event.AnswerQuestion(help = true))
        assertEquals(SosKind.SILENT, watch.state.emergency?.kind)
        assertNull(watch.state.openEmergency)
        assertFalse(Feel.SOS_STARTED in watch.felt)
    }

    @Test fun `İyiyim answers the open question too, but none that comes later`() {
        val watch = Watch()
        watch.summary(question = watch.question()).checkin().on(Event.SayOk).answer()
        assertNull(watch.state.question)
        assertTrue(watch.state.alerts.isEmpty())
        val later = Watch().on(Event.SayOk)
        later.summary(question = later.question()).answer()
        assertNotNull("it was asked after the tap", later.state.question)
    }

    // ---- SOS ----

    @Test fun `an SOS from start to end`() {
        val watch = Watch().on(startSos)
        val start = watch.sent.single()
        val id = start["id"]
        assertEquals(WatchLink.SOS_START, start.path)
        assertEquals("sos", start["kind"])
        assertEquals(watch.now.toIso(), start["at"])
        assertEquals(listOf(Feel.SOS_STARTED), watch.felt)
        assertEquals(SosStage.SENDING, watch.state.stage())

        watch.answer()
        assertEquals(SosStage.SENDING, watch.state.stage()) // the phone has it, the server not yet
        watch.summary(mySos = watch.mine(id, SosKind.SOS, SosState.SENT, SosPerson("m-can", "Can"), SosPerson("m-ayse", "Ayşe", Reach.REACHED)))
        assertEquals(SosStage.SENT, watch.state.stage())
        assertEquals(listOf("Ayşe", "Can"), watch.state.emergency?.people?.map { it.name })
        assertEquals(listOf(Feel.SOS_STARTED), watch.felt)

        val news = watch.mine(id, SosKind.SOS, SosState.SENT, SosPerson("m-can", "Can", Reach.COMING), SosPerson("m-ayse", "Ayşe", Reach.SEEN))
        watch.summary(mySos = news)
        assertEquals("Can", watch.state.emergency?.people?.first()?.name)
        assertEquals(Feel.GOOD_NEWS, watch.felt.last())
        assertEquals(1, watch.sent.size)
        val felt = watch.felt.size
        watch.summary(mySos = news)
        assertEquals("news is news only once", felt, watch.felt.size)

        watch.on(safe)
        assertNull(watch.state.emergency)
        assertEquals(WatchLink.SOS_END, watch.sent.last().path)
        assertEquals(id, watch.sent.last()["id"])
        assertEquals("safe", watch.sent.last()["reason"])
        assertNull(watch.state.notice) // not before the phone knows
        watch.answer()
        assertEquals(NoticeKind.SOS_OVER, watch.state.notice?.kind)
        assertTrue(watch.state.endings.isEmpty())
    }

    @Test fun `without a phone the SOS waits, says so and leaves the moment the phone is back`() {
        val watch = Watch(Phone.AWAY).on(startSos)
        assertEquals(SosStage.WAITING_FOR_PHONE, watch.state.stage())
        val asked = watch.now
        watch.pass(40 * 60_000L)
        assertEquals(SosStage.WAITING_FOR_PHONE, watch.state.stage())
        assertNull(watch.state.notice)
        val before = watch.sent.size
        watch.phoneIs(Phone.CONNECTED)
        assertEquals(before + 1, watch.sent.size)
        assertEquals(asked.toIso(), watch.sent.last()["at"])
        assertEquals(1, watch.sent.map { it["id"] }.distinct().size)
        watch.answer()
        assertEquals(true, watch.state.emergency?.accepted)
        val done = watch.sent.size
        watch.pass(3_600_000L)
        assertEquals(done, watch.sent.size)
    }

    @Test fun `a phone that does not answer is asked again and again`() {
        val watch = Watch().on(startSos).pass(60_000)
        assertTrue("${watch.sent.size}", watch.sent.size in 6..9)
        assertEquals(1, watch.sent.map { it.requestId }.distinct().size)
        assertEquals(SosStage.NO_ANSWER, watch.state.stage())
        watch.answer(to = watch.sent.first()) // an answer to any of the attempts counts
        assertEquals(true, watch.state.emergency?.accepted)
    }

    @Test fun `time alone sends nothing again`() {
        val watch = Watch().on(startSos)
        repeat(5) { watch.on(Event.Tick).on(Event.PhoneChanged(Phone.CONNECTED)) }
        assertEquals("not due yet", 1, watch.sent.size)
        watch.answer()
        repeat(5) { watch.pass(10_000).on(Event.Tick).on(Event.PhoneChanged(Phone.CONNECTED)) }
        assertEquals("the phone has it", 1, watch.sent.size)
        watch.on(safe)
        repeat(5) { watch.on(Event.Tick) }
        assertEquals(2, watch.sent.size)
    }

    @Test fun `once the phone has taken it, a later no changes nothing`() {
        val watch = Watch().on(startSos).pass(5_000)
        assertEquals(2, watch.sent.size)
        watch.answer(to = watch.sent[0]).answer(ok = false, message = "Telefonunda oturum aç.", to = watch.sent[1])
        assertEquals(true, watch.state.emergency?.accepted)
        assertNull(watch.state.emergency?.refusal)
    }

    @Test fun `waiting for days costs little and ends`() {
        val watch = Watch(Phone.AWAY).on(startSos).pass(25 * 3_600_000L)
        assertNull(watch.state.emergency)
        assertTrue("${watch.sent.size}", watch.sent.size < 350)
        assertNull(Reducer.nextWake(watch.state))
    }

    @Test fun `a phone that refuses is asked again, and the wearer is told`() {
        val watch = Watch().on(startSos).answer(ok = false, message = "Telefonunda oturum aç.")
        assertEquals(SosStage.REFUSED, watch.state.stage())
        assertEquals("Telefonunda oturum aç.", watch.state.emergency?.refusal)
        watch.pass(5_000)
        assertEquals(2, watch.sent.size)
        watch.answer()
        assertEquals(SosStage.SENDING, watch.state.stage())
    }

    @Test fun `no internet means text messages, and the watch says it`() {
        val watch = Watch().on(startSos).answer()
        watch.summary(mySos = watch.mine(watch.sent.single()["id"], state = SosState.SMS))
        assertEquals(SosStage.SMS, watch.state.stage())
    }

    @Test fun `an SOS that never left can be dropped without telling anybody`() {
        val watch = Watch(Phone.AWAY).on(startSos).on(Event.EndSos(EndReason.MISTAKE))
        assertTrue(watch.sent.none { it.path == WatchLink.SOS_END })
        assertEquals(NoticeKind.SOS_DROPPED, watch.state.notice?.kind)
        val before = watch.sent.size
        watch.phoneIs(Phone.CONNECTED).pass(60_000)
        assertEquals(before, watch.sent.size)
    }

    @Test fun `an SOS that may have left is always ended on the phone`() {
        val watch = Watch().on(startSos).phoneIs(Phone.AWAY).on(Event.EndSos(EndReason.MISTAKE))
        assertEquals(WatchLink.SOS_END, watch.sent.last().path)
        assertEquals("mistake", watch.sent.last()["reason"])
        assertEquals(1, watch.state.endings.size)
        watch.pass(30 * 60_000L).phoneIs(Phone.CONNECTED).answer()
        assertTrue(watch.state.endings.isEmpty())
        assertEquals(NoticeKind.SOS_OVER, watch.state.notice?.kind)
    }

    @Test fun `attempts that fail later do not make the first one unsent`() {
        val watch = Watch().on(startSos).phoneIs(Phone.AWAY).pass(20_000)
        assertTrue(watch.sent.size > 2)
        watch.on(Event.EndSos(EndReason.MISTAKE))
        assertEquals("the phone may have the first one", 1, watch.state.endings.size)
    }

    @Test fun `the end is told until the phone has taken it, but not for ever`() {
        val watch = Watch().on(startSos).answer().on(safe).answer(ok = false)
        assertEquals(1, watch.state.endings.size)
        assertNull(watch.state.notice)
        val before = watch.sent.size
        watch.pass(5_000)
        assertEquals(before + 1, watch.sent.size)
        assertEquals(WatchLink.SOS_END, watch.sent.last().path)
        watch.phoneIs(Phone.AWAY)
        assertNotNull("not even a sleeping app may forget it", Reducer.nextDuty(watch.state))
        watch.pass(25 * 3_600_000L)
        assertTrue(watch.state.endings.isEmpty())
        assertNull(Reducer.nextWake(watch.state))
    }

    @Test fun `an ended SOS stays ended, however much else happens`() {
        val watch = Watch().on(startSos).answer()
        val running = watch.mine(watch.sent.single()["id"])
        watch.on(safe)
        repeat(60) { watch.alert("""{"id":"x-$it","type":"chat.message","at":"${watch.now.toIso()}"}""") }
        watch.summary(mySos = running)
        assertNull(watch.state.emergency)
    }

    @Test fun `an SOS of the phone does not push aside the one it has yet to take`() {
        val watch = Watch().on(startSos)
        val own = watch.sent.single()["id"]
        watch.summary(mySos = watch.mine("s-phone", SosKind.CRASH))
        assertEquals(own, watch.state.emergency?.id)
        assertEquals(false, watch.state.emergency?.accepted)
        // Once it has taken it, the two are one, and the family answers to the older one.
        watch.answer()
        assertEquals("s-phone", watch.state.emergency?.id)
        assertEquals(SosStage.SENT, watch.state.stage())
        watch.summary()
        assertNull(watch.state.emergency)
    }

    @Test fun `a silent SOS that meets a loud one of the phone does not shake`() {
        val watch = Watch().on(startSilent)
        watch.summary(mySos = watch.mine("s-phone", SosKind.CRASH, SosState.SENT, SosPerson("m-can", "Can", Reach.COMING))).answer()
        assertEquals("s-phone", watch.state.emergency?.id)
        assertTrue("${watch.felt}", watch.felt.isEmpty())
    }

    @Test fun `a new SOS never ends together with the old one`() {
        val watch = Watch().on(startSos).answer()
        val old = watch.sent.single()["id"]
        watch.phoneIs(Phone.AWAY).on(safe).on(startSos).sent.clear()
        watch.phoneIs(Phone.CONNECTED)
        assertEquals("first the end, then the beginning", listOf(WatchLink.SOS_END, WatchLink.SOS_START), watch.sent.map { it.path })
        assertEquals(old, watch.sent.first()["id"])
        fun Watch.lastStart() = WatchLink.decode<SosStart>(sent.last { it.path == WatchLink.SOS_START }.json.encodeToByteArray())!!
        assertEquals("the first message may get lost", listOf(old), watch.lastStart().ended)
        assertNotEquals(old, watch.lastStart().id)
        watch.answer(to = watch.sent.first()).pass(4_000)
        assertNull("the phone knows it by now", watch.lastStart().ended)
        assertNotNull(watch.state.emergency)
    }

    @Test fun `out of reach a new call for help does not rely on an old one`() {
        for ((first, second) in listOf(startSilent to startSos, startSilent to startSilent, startSos to startSilent)) {
            val watch = Watch().on(first).answer()
            val old = watch.sent.single()["id"]
            watch.summary(mySos = watch.mine(old, first.kind)).phoneIs(Phone.AWAY).pass(3_600_000).on(second)
            val new = watch.state.emergency!!
            assertNotEquals("it may have been ended on the phone, and then this id starts nothing", old, new.id)
            assertEquals(second.kind, new.kind)
            assertFalse(new.accepted)
            watch.phoneIs(Phone.CONNECTED)
            assertEquals(new.id, watch.sent.last()["id"])
            watch.answer()
            assertEquals(new.id, watch.state.emergency?.id)
            // Should the old one run after all, the phone says so.
            watch.summary(mySos = watch.mine(old, second.kind))
            assertEquals(old, watch.state.emergency?.id)
            assertEquals(second.kind, watch.state.emergency?.kind)
        }
        val loud = Watch().on(startSos).answer().phoneIs(Phone.AWAY).on(startSos)
        assertEquals("the first one is before the wearer's eyes", 1, loud.sent.size)
    }

    @Test fun `an SOS that waited for a day is followed like any other`() {
        val watch = Watch(Phone.AWAY).on(startSos).pass(13 * 3_600_000L).phoneIs(Phone.CONNECTED).answer().pass(3_600_000)
        assertEquals(SosStage.SENDING, watch.state.stage())
        watch.pass(12 * 3_600_000L)
        assertNull("the server ends every SOS after twelve hours", watch.on(Event.Tick).state.emergency)
    }

    @Test fun `while one attempt is on its way nobody says that nothing has left`() {
        var ids = 0
        val reducer = Reducer { "id-${++ids}" }
        var state = WatchState(phone = Phone.CONNECTED)
        fun on(event: Event, at: Long) { state = reducer.step(state, event, at).state }
        on(startSos, 0)
        on(Event.Tick, 4_000)
        assertEquals(2, state.emergency?.inFlight)
        on(Event.Sent(state.emergency!!.requestId, left = false), 4_500)
        on(Event.EndSos(EndReason.MISTAKE), 5_000)
        assertEquals("the other one may arrive", 1, state.endings.size)
    }

    @Test fun `old news cannot bring an ended SOS back`() {
        val watch = Watch().on(startSos).answer()
        val running = watch.mine(watch.sent.single()["id"])
        watch.summary(mySos = running).on(safe).summary(mySos = running)
        assertNull(watch.state.emergency)
        watch.answer().summary(mySos = running)
        assertNull(watch.state.emergency)
        watch.summary().summary(mySos = running)
        assertNull(watch.state.emergency)
    }

    @Test fun `an SOS that left the watch late has its whole time from then on`() {
        val hour = 3_600_000L
        val watch = Watch(Phone.AWAY).on(startSos).pass(20 * hour).phoneIs(Phone.CONNECTED).answer().pass(5 * hour)
        assertEquals(true, watch.on(Event.Tick).state.emergency?.accepted)
        assertNull(watch.pass(8 * hour).on(Event.Tick).state.emergency)
    }

    @Test fun `a summary from before the SOS does not end it`() {
        val watch = Watch().on(startSos).summary().answer().summary()
        assertNotNull(watch.state.emergency)
        watch.summary(sos = listOf(Sos(watch.sent.single()["id"], "m-me", "Zeynep", SosKind.SOS, watch.now.toIso())))
        assertEquals(SosStage.SENT, watch.state.stage())
    }

    @Test fun `a minute later a summary without it means that it is over`() {
        val watch = Watch().on(startSos).answer().pass(60_001).summary()
        assertNull(watch.state.emergency)
        assertEquals(NoticeKind.SOS_OVER, watch.state.notice?.kind)
    }

    @Test fun `whoever calls for help is asked nothing`() {
        val watch = Watch()
        watch.summary(question = watch.question()).checkin().timer().on(startSos)
        assertNull(watch.state.question)
        assertTrue(watch.state.alerts.isEmpty())
        watch.checkin("c-2", level = 2).on(Event.SayOk).on(Event.AnswerQuestion(help = false))
        assertTrue(watch.state.alerts.isEmpty())
        assertEquals("an İyiyim would be taken for the all-clear", listOf(WatchLink.SOS_START), watch.sent.map { it.path })
        watch.siren()
        assertEquals(listOf(AlertKind.SIREN), watch.state.alerts.map { it.kind })
        watch.answer(to = watch.sent.first()).on(safe).answer()
        assertNotNull("afterwards the question is open again", watch.state.question)
    }

    @Test fun `the phone can start and end an SOS of its own`() {
        val watch = Watch()
        watch.summary(mySos = watch.mine("s-phone", SosKind.CRASH))
        assertEquals(SosStage.SENT, watch.state.stage())
        assertTrue(watch.sent.isEmpty())
        watch.summary()
        assertNull(watch.state.emergency)
        assertEquals(NoticeKind.SOS_OVER, watch.state.notice?.kind)
    }

    @Test fun `whoever is not safe reads that somebody else has ended their SOS`() {
        val watch = Watch().summary(members = reachable).on(startSos).answer()
        watch.sosOver(watch.sent.single()["id"], reason = "helped", endedBy = "m-mehmet", whose = "m-me", title = "SOS bitti")
        assertNull(watch.state.emergency)
        assertNull("the card says it", watch.state.notice)
        val card = watch.state.alerts.single()
        assertEquals(AlertKind.SOS_CLOSED, card.kind)
        assertEquals("m-me", card.memberId)
        assertNull("nobody rings themselves", card.phone)
        assertEquals("SOS bitti", watch.pass(1_800_000).state.alerts.single().title)
        val expired = Watch().summary().on(startSos).answer()
        expired.sosOver(expired.sent.single()["id"], reason = "expired", endedBy = null, whose = "m-me", title = "SOS bitti")
        assertEquals(AlertKind.SOS_CLOSED, expired.state.alerts.single().kind)
        val unclear = Watch().summary().on(startSos).answer()
        unclear.sosOver(unclear.sent.single()["id"], endedBy = null, whose = "m-me", title = "SOS bitti")
        assertEquals("no good news about oneself", AlertKind.SOS_CLOSED, unclear.state.alerts.single().kind)
    }

    @Test fun `whoever has ended their own SOS on the phone needs no card about it`() {
        // In a second family the wearer is another member.
        for (me in listOf("m-me", "m-me-there")) {
            val watch = Watch().summary().on(startSos).answer()
            watch.sosOver(watch.sent.single()["id"], whose = me, endedBy = me, title = "SOS bitti")
            assertNull(watch.state.emergency)
            assertTrue(watch.state.alerts.isEmpty())
            assertEquals(NoticeKind.SOS_OVER, watch.state.notice?.kind)
        }
    }

    @Test fun `without words of the server the end of the own SOS is a short notice`() {
        val watch = Watch().on(startSos).answer()
        watch.sosOver(watch.sent.single()["id"], whose = "m-me", endedBy = "m-me", title = null)
        assertNull(watch.state.emergency)
        assertTrue(watch.state.alerts.isEmpty())
        assertEquals(NoticeKind.SOS_OVER, watch.state.notice?.kind)
    }

    @Test fun `a second SOS starts nothing new while one runs`() {
        val watch = Watch().on(startSos).on(startSos).on(startSilent)
        assertEquals(1, watch.sent.size)
        assertEquals(SosKind.SOS, watch.state.emergency?.kind)
    }

    @Test fun `a new SOS after the last one has a new id`() {
        val watch = Watch().on(startSos).answer().on(safe).answer().on(startSos)
        val ids = watch.sent.filter { it.path == WatchLink.SOS_START }.map { it["id"] }
        assertEquals(2, ids.distinct().size)
        assertNotNull(watch.state.emergency)
    }

    // ---- silent SOS ----

    @Test fun `a silent SOS leaves no trace`() {
        val watch = Watch()
        watch.summary(question = watch.question()).siren()
        watch.on(startSilent)
        assertEquals("silent", watch.sent.last()["kind"])
        assertTrue(watch.state.alerts.isEmpty())
        assertNull(watch.state.openEmergency)
        assertNull(watch.state.notice)
        watch.answer().siren("e-2").sosFrom().checkin(level = 2).timer().sosOver()
        assertTrue(watch.state.alerts.isEmpty())
        val id = watch.sent.last()["id"]
        watch.summary(mySos = watch.mine(id, SosKind.SILENT, SosState.SENT, SosPerson("m-can", "Can")))
        watch.summary(mySos = watch.mine(id, SosKind.SILENT, SosState.SENT, SosPerson("m-can", "Can", Reach.COMING)))
        watch.pass(10 * 60_000L).summary()
        assertNull(watch.state.emergency)
        assertNull(watch.state.notice)
        assertTrue("${watch.felt}", watch.felt.isEmpty())
    }

    @Test fun `not even a phone that is away gives it away`() {
        val watch = Watch(Phone.AWAY).on(startSilent).pass(5 * 60_000L)
        assertTrue(watch.felt.isEmpty())
        assertNull(watch.state.notice)
        watch.phoneIs(Phone.CONNECTED).answer()
        assertEquals(true, watch.state.emergency?.accepted)
        assertTrue(watch.felt.isEmpty())
    }

    @Test fun `a silent SOS cannot be ended on the watch`() {
        val watch = Watch().on(startSilent).answer().on(safe).on(Event.EndSos(EndReason.MISTAKE))
        assertEquals(listOf(WatchLink.SOS_START), watch.sent.map { it.path })
        assertNotNull(watch.state.emergency)
        val away = Watch(Phone.AWAY).on(startSilent).on(safe)
        assertNotNull(away.state.emergency)
    }

    @Test fun `the end of a silent SOS shows as little as its start`() {
        val watch = Watch().summary().on(startSilent).answer()
        val id = watch.sent.last()["id"]
        watch.sosOver(id, reason = "helped", endedBy = "m-mehmet", whose = "m-me", title = "SOS bitti")
        assertNull(watch.state.emergency)
        assertTrue(watch.state.alerts.isEmpty())
        assertNull(watch.state.notice)
        assertTrue(watch.felt.isEmpty())
    }

    @Test fun `the end of a silent SOS shows nothing, however late it comes and wherever it was`() {
        fun silent() = Watch().summary().on(startSilent).answer()
        fun Watch.end(by: String? = null, whose: String = "m-me") =
            sosOver(sent.first()["id"], reason = "expired", endedBy = by, whose = whose, title = "SOS bitti")
        val nextDay = silent().pass(13 * 3_600_000L).end()
        val signedOut = silent().pass(60_001).summary(signedIn = false).summary().end()
        val otherFamily = silent().end(by = "m-me-there", whose = "m-me-there")
        for (watch in listOf(nextDay, signedOut, otherFamily)) {
            assertNull(watch.state.emergency)
            assertTrue(watch.state.alerts.isEmpty())
            assertNull(watch.state.notice)
            assertTrue(watch.felt.isEmpty())
        }
    }

    @Test fun `an end without words says nothing on a watch that knew nothing of the SOS`() {
        // So a silent one ends that was started on the phone while the watch lay on its charger.
        val ends = listOf(
            Watch().summary().sosOver(whose = null, endedBy = "m-me", title = null),
            Watch().sosOver(whose = null, endedBy = "m-me-there", title = null),
            Watch().summary().sosOver(whose = null, reason = "expired", endedBy = null, title = null),
        )
        for (watch in ends) {
            assertTrue(watch.state.alerts.isEmpty())
            assertNull(watch.state.notice)
            assertTrue(watch.felt.isEmpty())
        }
        assertEquals(AlertKind.SOS_OVER, Watch().sosFrom().sosOver(title = null).state.alerts.single().kind)
    }

    @Test fun `a silent SOS of the phone is as quiet as one of the watch`() {
        val phone = Watch().siren().on(Event.SayOk)
        phone.summary(mySos = phone.mine("s-phone", SosKind.SILENT))
        val own = Watch().siren().on(Event.SayOk).on(startSilent)
        for (watch in listOf(phone, own)) {
            assertTrue(watch.state.silentRunning)
            assertTrue(watch.state.alerts.isEmpty())
            watch.answer(to = watch.sent.first()).pass(60_000)
            assertNull("what was on its way must not come back with a word", watch.state.notice)
            assertTrue("${watch.felt}", watch.felt.isEmpty())
        }
    }

    @Test fun `a silent SOS does not leave the watch deaf for ever`() {
        // The phone never says that it is over: a minute after it took it, a summary without it is enough.
        val told = Watch().on(startSilent).answer().summary()
        assertTrue("a summary may have been on its way already", told.state.silentRunning)
        told.pass(60_001).summary()
        assertFalse(told.state.silentRunning)
        assertEquals(1, told.siren().state.alerts.size)
        // The phone says nothing at all any more: the server ends every SOS after twelve hours.
        val alone = Watch().on(startSilent).answer().pass(12 * 3_600_000L)
        assertTrue(alone.siren().state.alerts.isEmpty())
        alone.pass(1)
        assertEquals(1, alone.siren("e-2").state.alerts.size)
    }

    @Test fun `a silent SOS can become a loud one and stays the same emergency`() {
        val watch = Watch().on(startSilent).answer()
        val id = watch.sent.last()["id"]
        watch.summary(mySos = watch.mine(id, SosKind.SILENT)).on(startSos)
        assertEquals("sos", watch.sent.last()["kind"])
        assertEquals(id, watch.sent.last()["id"])
        assertEquals(listOf(Feel.SOS_STARTED), watch.felt)
        assertNotNull(watch.state.openEmergency)
        watch.summary(mySos = watch.mine(id, SosKind.SILENT)) // written before the phone knew
        assertEquals(SosKind.SOS, watch.state.emergency?.kind)
        assertEquals(false, watch.state.emergency?.accepted)
        watch.answer()
        assertEquals(true, watch.state.emergency?.accepted)
    }

    @Test fun `an answer to the silent SOS does not count for the loud one`() {
        val watch = Watch().on(startSilent)
        val silent = watch.sent.single()
        watch.on(startSos)
        assertNotEquals(silent.requestId, watch.sent.last().requestId)
        watch.answer(to = silent)
        assertEquals(false, watch.state.emergency?.accepted)
        watch.answer()
        assertEquals(true, watch.state.emergency?.accepted)
    }

    // ---- alerts ----

    @Test fun `a siren rings, is answered and stops`() {
        val watch = Watch().siren()
        val alert = watch.state.alerts.single()
        assertEquals(AlertKind.SIREN, alert.kind)
        assertEquals("Mehmet", alert.name)
        assertEquals(watch.now + 60_000, alert.buzzUntil)
        watch.on(Event.AnswerAlert(alert.key))
        assertEquals(watch.now, watch.state.alerts.single().buzzUntil) // quiet as soon as the finger is on it
        assertEquals(WatchLink.SIREN_ANSWER, watch.sent.single().path)
        assertEquals("tok-siren", watch.sent.single()["token"])
        watch.answer()
        assertTrue(watch.state.alerts.isEmpty())
        assertEquals(NoticeKind.ANSWERED, watch.state.notice?.kind)
    }

    @Test fun `a siren nobody answers ends by itself and may ring again`() {
        val watch = Watch().siren(ringSec = 30).pass(29_999)
        assertEquals(1, watch.state.alerts.size)
        watch.pass(1)
        assertTrue(watch.state.alerts.isEmpty())
        watch.pass(60_000).siren(ringSec = 30)
        assertEquals(1, watch.state.alerts.size)
    }

    @Test fun `a siren rings again although the watch has slept through the end of the last one`() {
        val watch = Watch().siren(ringSec = 30)
        watch.now += 60_000 // the app was stopped, and nobody told it the time
        watch.siren(ringSec = 30)
        assertEquals(watch.now + 30_000, watch.state.alerts.single().buzzUntil)
    }

    @Test fun `a swiped notification calms the wrist and is no answer`() {
        val watch = Watch().sosFrom().siren().timer()
        watch.state.alerts.map { it.key }.forEach { watch.on(Event.AlertPutAway(it)) }
        assertNull(watch.state.ringing(watch.now))
        assertEquals(3, watch.state.alerts.size)
        assertTrue("nobody is told that it was seen", watch.sent.isEmpty() && watch.state.alerts.none { it.seen })
    }

    @Test fun `the same envelope twice is one alert`() {
        val watch = Watch().siren().on(Event.AnswerAlert("siren:12")).answer().siren()
        assertTrue(watch.state.alerts.isEmpty())
    }

    @Test fun `without an answer the wearer hears it, also when the siren has ended by then`() {
        val watch = Watch().siren(ringSec = 5).on(Event.AnswerAlert("siren:12")).pass(ANSWER_WITHIN)
        assertTrue(watch.state.alerts.isEmpty())
        assertEquals(NoticeKind.NO_ANSWER, watch.state.notice?.kind)
    }

    @Test fun `an answer that did not get through leaves the alert open`() {
        val watch = Watch().siren().phoneIs(Phone.AWAY).on(Event.AnswerAlert("siren:12"))
        assertEquals(Problem(NoticeKind.NO_PHONE), watch.state.alerts.single().problem)
        assertNull(watch.state.notice)
        assertEquals(listOf(Feel.FAILED), watch.felt)
        watch.phoneIs(Phone.CONNECTED).on(Event.AnswerAlert("siren:12"))
        assertNull(watch.state.alerts.single().problem)
        watch.answer()
        assertTrue(watch.state.alerts.isEmpty())
    }

    @Test fun `the most urgent alert is on top`() {
        val watch = Watch().checkin().timer().siren().critical().sosFrom()
        val order = listOf(AlertKind.SOS, AlertKind.HELP, AlertKind.TIMER, AlertKind.SIREN, AlertKind.CHECKIN)
        assertEquals(order, watch.state.alerts.map { it.kind })
    }

    @Test fun `whom the wearer is on the way to makes room for everybody who still waits`() {
        val watch = Watch().sosFrom().pass(5_000).sosFrom("Can", "s-10").critical()
        assertEquals("the newer of two alike", "sos:s-10", watch.state.alerts.first().key)
        watch.on(Event.AnswerAlert("sos:s-10")).answer()
        assertEquals(listOf("sos:s-9", "checkin.unanswered:9", "sos:s-10"), watch.state.alerts.map { it.key })
    }

    @Test fun `nothing less urgent takes the glass`() {
        val watch = Watch().checkin().siren().sosFrom().pass(5_000).sosFrom("Can", "s-10")
        val (newer, older, siren, question) = watch.state.alerts
        assertTrue(newer.mayCover(older) && newer.mayCover(siren) && siren.mayCover(question) && question.mayCover(null))
        assertFalse(question.mayCover(siren) || siren.mayCover(older) || older.mayCover(newer))
        assertTrue("that one has its answer", question.mayCover(newer.copy(coming = true)))
    }

    @Test fun `the most urgent alert that still rings sets the rhythm`() {
        val watch = Watch().sosFrom().pass(50_000).siren()
        assertEquals(AlertKind.SOS, watch.state.ringing(watch.now)?.kind)
        assertEquals(AlertKind.SIREN, watch.state.ringing(watch.now + 10_000)?.kind)
        assertNull(watch.state.ringing(watch.now + 60_000))
    }

    @Test fun `whatever is critical rings like an SOS, with the buttons of the server`() {
        val watch = Watch().critical(
            """{"id":"call","label":"Ara","kind":"dial","phone":"+905550000004"},
            {"id":"settle","label":"Konuştum, iyi","kind":"server","token":"tok-settle"},
            {"id":"later","label":"Sonra","kind":"snooze","minutes":10},
            {"id":"note","label":"Yaz","kind":"server","token":"tok-note","input":"text"}""",
            phone = "+905550000004",
        )
        val alert = watch.state.alerts.single()
        assertEquals(AlertKind.HELP, alert.kind)
        assertEquals(watch.now + 60_000, alert.buzzUntil)
        assertEquals("only what works on a watch", listOf("call", "settle"), alert.actions.map { it.id })
        assertNull("one button to call is enough", alert.phone)
        watch.on(Event.AnswerAlert(alert.key, action = "settle"))
        assertEquals(WatchLink.ANSWER, watch.sent.single().path)
        assertEquals("tok-settle", watch.sent.single()["token"])
        watch.answer()
        assertTrue(watch.state.alerts.isEmpty())
        assertEquals(NoticeKind.ANSWERED, watch.state.notice?.kind)
        assertEquals("+905550000005", Watch().critical(phone = "+905550000005", type = "timer.alert").state.alerts.single().phone)
    }

    @Test fun `close to somebody who hides nothing of it ever shows on the wrist, not even its end`() {
        val watch = Watch().summary(members = reachable).sosFrom(kind = "silent", quiet = true)
        assertTrue(watch.state.alerts.isEmpty())
        watch.sosOver(quiet = true)
        assertTrue(watch.state.alerts.isEmpty())
        assertNull(watch.state.notice)
        assertTrue("${watch.felt}", watch.felt.isEmpty())
    }

    @Test fun `whoever comes close to somebody who hides loses the card, and has it again further away`() {
        val watch = Watch().summary(members = reachable).sosFrom(kind = "silent")
        assertEquals(1, watch.state.alerts.size)
        watch.sosFrom(kind = "silent", quiet = true, envelope = "e-near")
        assertTrue(watch.state.alerts.isEmpty())
        watch.sosFrom(kind = "silent", envelope = "e-far")
        assertEquals(watch.now + 60_000, watch.state.alerts.single().buzzUntil)
        watch.sosOver(quiet = true)
        assertTrue(watch.state.alerts.isEmpty())
        // Also whoever is on the way: they are there now.
        val helper = Watch().sosFrom(kind = "silent").on(Event.AnswerAlert("sos:s-9")).answer().sosFrom(kind = "silent", quiet = true, envelope = "e-near")
        assertTrue(helper.state.alerts.isEmpty())
    }

    @Test fun `nobody is offered to ring somebody whose silent SOS is over without their word`() {
        val watch = Watch().summary(members = reachable).sosFrom(kind = "silent")
        assertNull("a ringing phone could betray them", watch.state.alerts.single().phone)
        watch.sosOver(reason = "expired", endedBy = null, title = "Ayşe güvende olduğunu bildirmedi")
        assertNull(watch.state.alerts.single().phone)
        assertTrue(Watch().sosOver(sound = "none").felt.isEmpty()) // the card itself was closed before
    }

    @Test fun `nobody is offered a way to ring somebody who hides, whatever the alert is about`() {
        val buttons = """{"id":"call","label":"Ara","kind":"dial","phone":"+905550000004"},
            {"id":"settle","label":"Konuştum, iyi","kind":"server","token":"tok-settle"}"""
        fun Watch.timerRanOut() = critical(buttons, type = "timer.alert").critical(phone = "+905550000004")
        val before = Watch()
        before.summary(sos = listOf(Sos("s-9", "m-can", "Can", SosKind.SILENT, before.now.toIso()))).timerRanOut()
        val after = Watch().timerRanOut().sosFrom("Can", kind = "silent", quiet = true, whose = "m-can")
        for (watch in listOf(before, after)) {
            assertEquals(listOf("settle"), watch.state.alerts.flatMap { it.actions }.map { it.id })
            assertTrue(watch.state.alerts.all { it.phone == null })
        }
        assertEquals("only of those who do", listOf("call", "settle"), Watch().timerRanOut().state.alerts.flatMap { it.actions }.map { it.id })
    }

    @Test fun `a silent SOS that becomes loud is news also for whoever is on the way`() {
        val watch = Watch().sosFrom(kind = "silent").on(Event.AnswerAlert("sos:s-9")).answer().sosFrom(envelope = "e-loud")
        val alert = watch.state.alerts.single()
        assertFalse("nobody counts on what they said to the silent one", alert.coming)
        assertFalse(alert.silent)
        assertEquals("+905550000001", alert.phone)
        assertEquals(watch.now + 60_000, alert.buzzUntil)
    }

    @Test fun `an SOS that rings again does not bother whoever is on the way`() {
        val watch = Watch().sosFrom().on(Event.AnswerAlert("sos:s-9")).answer().sosFrom(envelope = "e-again")
        val alert = watch.state.alerts.single()
        assertTrue(alert.coming)
        assertTrue(alert.buzzUntil <= watch.now)
        val idle = Watch().sosFrom().pass(120_000).sosFrom(envelope = "e-again")
        assertEquals(idle.now + 60_000, idle.state.alerts.single().buzzUntil)
    }

    @Test fun `another call for help rings again, also for whoever has said that they are coming`() {
        val watch = Watch()
        val first = watch.now
        watch.sosFrom(alarm = first).on(Event.AnswerAlert("sos:s-9")).answer().pass(180_000).sosFrom(envelope = "e-again", alarm = first)
        assertTrue(watch.state.alerts.single().coming)
        assertNull(watch.state.ringing(watch.now))
        watch.pass(600_000).sosFrom(envelope = "e-anew", alarm = watch.now)
        assertFalse("the server has forgotten the first answer", watch.state.alerts.single().coming)
        assertEquals(watch.now + 60_000, watch.state.alerts.single().buzzUntil)
    }

    @Test fun `an SOS in the family is seen, answered and closed`() {
        val watch = Watch().sosFrom()
        val key = watch.state.alerts.single().key
        watch.on(Event.AlertSeen(key)).on(Event.AlertSeen(key))
        assertEquals(1, watch.sent.size)
        assertEquals("tok-seen", watch.sent.single()["token"])
        watch.answer().on(Event.AlertSeen(key))
        assertEquals("once is enough", 1, watch.sent.size)
        assertNull(watch.state.notice)
        watch.on(Event.AnswerAlert(key))
        assertEquals("tok-coming", watch.sent.last()["token"])
        watch.answer()
        assertEquals(true, watch.state.alerts.single().coming)
        assertEquals(NoticeKind.COMING, watch.state.notice?.kind)
        watch.on(Event.CloseAlert(key))
        assertTrue(watch.state.alerts.isEmpty())
    }

    @Test fun `a look that could not be told is told with the next touch`() {
        val watch = Watch().sosFrom().phoneIs(Phone.AWAY)
        val key = watch.state.alerts.single().key
        watch.on(Event.AlertSeen(key)).phoneIs(Phone.CONNECTED).on(Event.AlertSeen(key))
        assertEquals(listOf("tok-seen", "tok-seen"), watch.sent.map { it["token"] })
        assertNull(watch.state.notice)
    }

    @Test fun `an SOS that is gone from the summary is over, but nobody has said that it ended well`() {
        val watch = Watch().sosFrom().summary()
        assertEquals("that summary was written before", AlertKind.SOS, watch.state.alerts.single().kind)
        val running = listOf(Sos("s-9", "m-ayse", "Ayşe", SosKind.SOS, watch.now.toIso()))
        watch.summary(sos = running).summary()
        val card = watch.state.alerts.single()
        assertEquals(AlertKind.SOS_CLOSED, card.kind)
        assertEquals("the first thing to do is to ring them", "+905550000001", card.phone)
        assertNull(watch.state.ringing(watch.now))
        watch.summary(sos = running)
        assertEquals("it was the summary that was wrong", AlertKind.SOS, watch.state.alerts.single().kind)
        watch.summary().sosOver(reason = "expired", endedBy = null, title = "Ayşe güvende olduğunu bildirmedi")
        assertEquals("Ayşe güvende olduğunu bildirmedi", watch.state.alerts.single().title)
        assertEquals("+905550000001", watch.state.alerts.single().phone)
        watch.summary(sos = running)
        assertEquals("now somebody has said it", AlertKind.SOS_CLOSED, watch.state.alerts.single().kind)
    }

    @Test fun `a call for help that arrives after its end is over`() {
        val watch = Watch().sosOver().sosFrom()
        assertEquals(listOf(AlertKind.SOS_OVER), watch.state.alerts.map { it.kind })
        assertTrue(watch.pass(3_600_000).sosFrom(envelope = "e-again").state.alerts.isEmpty())
    }

    @Test fun `an answer that comes back late does not wipe the end of the SOS away`() {
        for (ok in listOf(true, false)) {
            val watch = Watch().sosFrom().on(Event.AnswerAlert("sos:s-9")).sosOver().answer(ok)
            assertEquals(AlertKind.SOS_OVER, watch.state.alerts.single().kind)
            assertNull(watch.state.alerts.single().problem)
            assertNull(watch.state.notice)
        }
    }

    @Test fun `a touch calms a question but not a siren or the safety timer`() {
        val watch = Watch().checkin(level = 2).siren().timer()
        watch.state.alerts.map { it.key }.forEach { watch.on(Event.AlertSeen(it)) }
        val buzzing = watch.state.alerts.filter { it.buzzUntil > watch.now }.map { it.kind }
        assertEquals(listOf(AlertKind.TIMER, AlertKind.SIREN), buzzing)
    }

    @Test fun `the end of an SOS is good news, also for those who closed it`() {
        val watch = Watch().sosFrom().sosOver()
        assertEquals(AlertKind.SOS_OVER, watch.state.alerts.single().kind)
        assertEquals("Ayşe güvende", watch.state.alerts.single().title)
        assertEquals("Ayşe", watch.state.alerts.single().name)
        assertNull("nobody has to be rung any more", Watch().summary(members = reachable).sosFrom().sosOver().state.alerts.single().phone)
        assertEquals(Feel.GOOD_NEWS, watch.felt.last())
        watch.on(Event.AlertEnded("sos:s-9"))
        assertEquals(1, watch.state.alerts.size) // the phone takes its notification away; the news stays a moment
        assertTrue(watch.pass(20_000).state.alerts.isEmpty())
        val closed = Watch().sosFrom().on(Event.CloseAlert("sos:s-9")).sosOver()
        assertEquals(AlertKind.SOS_OVER, closed.state.alerts.single().kind)
    }

    @Test fun `only the person can say that they are safe`() {
        val ends = listOf(
            Watch().sosFrom().sosOver(reason = "expired", endedBy = null, title = "Ayşe güvende olduğunu bildirmedi"),
            Watch().sosFrom().sosOver(reason = "helped", endedBy = "m-mehmet", title = "SOS bitti: Ayşe"),
            Watch().sosFrom().sosOver(reason = "safe", endedBy = "m-mehmet", title = "SOS bitti: Ayşe"),
        )
        for (watch in ends) {
            val card = watch.state.alerts.single()
            assertEquals(AlertKind.SOS_CLOSED, card.kind)
            assertEquals("the first thing to do is to ring them", "+905550000001", card.phone)
            assertEquals(Feel.FAILED, watch.felt.last())
            watch.on(Event.AlertEnded("sos:s-9"))
            assertEquals("bad news stays until it is read", 1, watch.pass(3_600_000).state.alerts.size)
        }
    }

    @Test fun `with the alert closed the family still knows whom to ring`() {
        fun numberAfter(kind: SosKind?): String? {
            val watch = Watch()
            watch.summary(sos = listOfNotNull(kind?.let { Sos("s-9", "m-ayse", "Ayşe", it, watch.now.toIso()) }), members = reachable)
            watch.sosFrom(kind = if (kind == SosKind.SILENT) "silent" else "sos").on(Event.CloseAlert("sos:s-9"))
            return watch.sosOver(reason = "expired", endedBy = null, title = "Ayşe güvende olduğunu bildirmedi").state.alerts.single().phone
        }
        assertEquals("+905550000001", numberAfter(SosKind.SOS))
        assertNull("they may still be hiding", numberAfter(SosKind.SILENT))
        assertNull("nobody knows whether they do", numberAfter(null))
    }

    @Test fun `an end that comes too late is news only for whoever still has the call before their eyes`() {
        val watch = Watch().sosFrom().sosOver(lasts = -1)
        assertEquals("Ayşe güvende", watch.state.alerts.single().title)
        assertTrue("without a shake", watch.felt.isEmpty())
        val worse = Watch().sosFrom().sosOver(reason = "expired", endedBy = null, title = "Ayşe güvende olduğunu bildirmedi", lasts = -1)
        assertEquals(AlertKind.SOS_CLOSED, worse.pass(3_600_000).state.alerts.single().kind)
        assertTrue(Watch().sosOver(lasts = -1).state.alerts.isEmpty())
    }

    @Test fun `a clock that is wrong does not silence an emergency`() {
        val watch = Watch().sosFrom(lasts = -5 * 60_000L)
        assertEquals(watch.now + 60_000, watch.state.alerts.single().until)
        assertEquals(1, watch.pass(59_000).state.alerts.size)
    }

    @Test fun `after safe may still come mistake`() {
        val watch = Watch().sosFrom().sosOver().pass(5 * 60_000L)
            .sosOver(reason = "mistake", title = "Yanlış alarm", envelope = "e-mistake")
        assertEquals(AlertKind.SOS_OVER, watch.state.alerts.single().kind)
        assertEquals("Yanlış alarm", watch.state.alerts.single().title)
    }

    @Test fun `the safety timer says who will be told`() {
        val watch = Watch().summary().timer(people = listOf("m-ayse", "m-unknown"))
        assertEquals(listOf("Ayşe"), watch.state.alerts.single().people)
        assertEquals(emptyList<String>(), Watch().timer(people = listOf("m-ayse")).state.alerts.single().people)
    }

    @Test fun `an alert ends when the phone says so`() {
        val watch = Watch().checkin().siren().on(Event.AlertEnded("siren:12"))
        assertEquals(listOf("checkin:c-1"), watch.state.alerts.map { it.key })
    }

    @Test fun `a louder question takes the place of the quiet one`() {
        val watch = Watch().checkin().checkin(level = 2)
        assertEquals(AlertKind.CHECKIN_LOUD, watch.state.alerts.single().kind)
    }

    @Test fun `a question answered elsewhere disappears, but only then`() {
        val watch = Watch().checkin().summary() // that summary was written before the question
        assertEquals(1, watch.state.alerts.size)
        watch.summary(question = watch.question()).summary()
        assertTrue(watch.state.alerts.isEmpty())
        // The summary can also be faster than the alert.
        val known = Watch()
        known.summary(question = known.question()).checkin().summary()
        assertTrue(known.state.alerts.isEmpty())
    }

    @Test fun `a question answered on the home screen does not ring later`() {
        val watch = Watch()
        watch.summary(question = watch.question()).on(Event.AnswerQuestion(false)).answer().checkin().checkin(level = 2)
        assertTrue(watch.state.alerts.isEmpty())
    }

    @Test fun `the safety timer counts from when it ran out`() {
        val watch = Watch().timer(startedAgo = 30_000)
        assertEquals(watch.now + 90_000, watch.state.alerts.single().due)
        assertEquals(watch.now + 90_000, watch.state.alerts.single().buzzUntil)
        val late = Watch().timer(startedAgo = 119_000)
        assertEquals(late.now + 10_000, late.state.alerts.single().due)
        val slow = Watch().timer(startedAgo = -5 * 60_000L) // the watch is five minutes behind
        assertEquals("never more than there ever were", slow.now + 120_000, slow.state.alerts.single().due)
        assertEquals(slow.now, slow.state.alerts.single().at)
        watch.on(Event.AnswerAlert("timer:5"))
        assertEquals("tok-timer", watch.sent.single()["token"])
    }

    @Test fun `once the others have been told, the safety timer can still be answered`() {
        val watch = Watch().timer()
        assertEquals("the page changes at that moment", watch.now + 120_000, Reducer.nextWake(watch.state))
        watch.pass(119_999)
        assertNotNull(watch.state.alerts.single().due)
        watch.pass(1)
        assertNull(watch.state.alerts.single().due)
        assertNull("the wrist has a rest", watch.state.ringing(watch.now))
        watch.pass(3_600_000).on(Event.AnswerAlert("timer:5")).answer()
        assertEquals("tok-timer", watch.sent.single()["token"])
        assertTrue(watch.state.alerts.isEmpty())
    }

    @Test fun `the safety timer goes when its alarm does`() {
        assertEquals(1, Watch().timer().pass(12 * 3_600_000L - 1).state.alerts.size)
        assertEquals(emptyList<Alert>(), Watch().timer().pass(12 * 3_600_000L).state.alerts)
        val short = Watch().timer(lasts = 10 * 60_000L)
        assertEquals("nor is it worth more than the server says", short.now + 10 * 60_000L, short.state.alerts.single().until)
        val shorter = Watch().timer(lasts = 60_000L)
        assertEquals("but the two minutes are always there", shorter.now + 120_000, shorter.state.alerts.single().until)
    }

    @Test fun `more time is the second answer of the safety timer`() {
        val watch = Watch().timer()
        assertEquals("the first one the watch has itself", listOf("15 dakika daha"), watch.state.alerts.single().actions.map { it.label })
        watch.on(Event.AnswerAlert("timer:5", action = "more"))
        assertEquals("tok-more", watch.sent.single()["token"])
        watch.answer(message = "Yeni bitiş saati 22:45.")
        assertTrue(watch.state.alerts.isEmpty())
        assertEquals("Yeni bitiş saati 22:45.", watch.state.notice?.message)
    }

    @Test fun `news that is too old is not told`() {
        val watch = Watch()
        watch.alert("""{"id":"e","type":"checkin.ask","at":"${(watch.now - 7_200_000).toIso()}","expiresAt":"${(watch.now - 1).toIso()}","data":{"checkinId":"c","okToken":"a","helpToken":"b"}}""")
        assertTrue(watch.state.alerts.isEmpty())
    }

    @Test fun `envelopes the watch cannot read are left alone`() {
        val watch = Watch()
        watch.alert("""{"id":"e1","type":"chat.message","at":"${watch.now.toIso()}"}""")
        watch.alert("""{"id":"e2","type":"siren.start","at":"${watch.now.toIso()}","data":{"ringSec":"loud"}}""")
        watch.alert("""{"id":"e3","type":"chat.message","at":"${watch.now.toIso()}","notify":{"title":"Ayşe","body":"Selam","tag":"chat"}}""")
        assertTrue(watch.state.alerts.isEmpty())
    }

    @Test fun `signing out clears the wrist`() {
        val watch = Watch().checkin().summary(signedIn = false)
        assertTrue(watch.state.signedOut)
        assertNull(watch.state.family)
        assertTrue(watch.state.alerts.isEmpty())
    }

    @Test fun `a phone that is signed out from elsewhere goes on with the SOS, and so does the watch`() {
        val watch = Watch().on(startSos).answer()
        val id = watch.state.emergency!!.id
        watch.summary(mySos = watch.mine(id)).pass(60_000).summary(signedIn = false, mySos = watch.mine(id, state = SosState.SMS))
        assertNull(watch.state.family)
        assertEquals(SosState.SMS, watch.state.openEmergency?.state)
        watch.pass(600_000).summary(signedIn = false, mySos = watch.mine(id, state = SosState.SMS))
        assertEquals(id, watch.state.openEmergency?.id)
    }

    @Test fun `signed out without a word about the SOS, the watch does not call it over`() {
        val watch = Watch().on(startSos).answer()
        val id = watch.state.emergency!!.id
        watch.summary(mySos = watch.mine(id)).pass(600_000).summary(signedIn = false)
        assertNull(watch.state.emergency)
        assertNull(watch.state.notice)
        watch.summary(signedIn = false, mySos = watch.mine(id))
        assertEquals(id, watch.state.openEmergency?.id)
    }

    @Test fun `without the app on the phone the data goes too`() {
        val watch = Watch().checkin().summary().on(Event.SummaryGone)
        assertNull(watch.state.summary)
        assertTrue(watch.state.alerts.isEmpty())
    }

    @Test fun `a watch with nothing to do sleeps`() {
        val watch = Watch().summary()
        assertNull(Reducer.nextWake(watch.state))
        watch.on(startSos).answer()
        assertNull(Reducer.nextWake(watch.state))
    }

    private fun WatchState.stage() = emergency?.stage(phone)

    /** A family whose numbers the summary knows, that of the wearer included. */
    private val reachable = listOf(Member("m-ayse", "Ayşe", phone = "+905550000001"), Member("m-me", "Zeynep", phone = "+905550000003"))
}
