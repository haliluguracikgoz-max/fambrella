package online.fambrella.wear.core

import online.fambrella.watchlink.EndReason
import online.fambrella.watchlink.Reach
import online.fambrella.watchlink.Sos
import online.fambrella.watchlink.SosKind
import online.fambrella.watchlink.SosPerson
import online.fambrella.watchlink.SosState
import online.fambrella.watchlink.WatchLink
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

    @Test fun `İyiyim answers the open question too`() {
        val watch = Watch()
        watch.summary(question = watch.question()).checkin().on(Event.SayOk).answer()
        assertNull(watch.state.question)
        assertTrue(watch.state.alerts.isEmpty())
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

        watch.summary(mySos = watch.mine(id, SosKind.SOS, SosState.SENT, SosPerson("m-can", "Can", Reach.COMING), SosPerson("m-ayse", "Ayşe", Reach.SEEN)))
        assertEquals("Can", watch.state.emergency?.people?.first()?.name)
        assertEquals(Feel.GOOD_NEWS, watch.felt.last())
        assertEquals(1, watch.sent.size)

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

    @Test fun `a summary from before the SOS does not end it`() {
        val watch = Watch().on(startSos).summary().answer().summary()
        assertNotNull(watch.state.emergency)
        watch.summary(sos = listOf(Sos(watch.sent.single()["id"], "m-me", "Zeynep", SosKind.SOS, watch.now.toIso())))
        assertEquals(SosStage.SENT, watch.state.stage())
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

    @Test fun `an admin can end it`() {
        val watch = Watch().on(startSos).answer()
        watch.sosOver(watch.sent.single()["id"])
        assertNull(watch.state.emergency)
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
        watch.answer().siren("e-2").sosFrom().checkin(level = 2).timer()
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

    @Test fun `a silent SOS ends as quietly as İyiyim`() {
        val watch = Watch().on(startSilent).answer().on(safe)
        assertEquals("safe", watch.sent.last()["reason"])
        watch.answer()
        assertEquals(NoticeKind.OK_SENT, watch.state.notice?.kind)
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

    @Test fun `the same envelope twice is one alert`() {
        val watch = Watch().siren().on(Event.AnswerAlert("siren:12")).answer().siren()
        assertTrue(watch.state.alerts.isEmpty())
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
        val watch = Watch().checkin().timer().siren().sosFrom()
        assertEquals(listOf(AlertKind.SOS, AlertKind.SIREN, AlertKind.TIMER, AlertKind.CHECKIN), watch.state.alerts.map { it.kind })
    }

    @Test fun `an SOS in the family is seen, answered and closed`() {
        val watch = Watch().sosFrom()
        val key = watch.state.alerts.single().key
        watch.on(Event.AlertSeen(key)).on(Event.AlertSeen(key))
        assertEquals(1, watch.sent.size)
        assertEquals("tok-seen", watch.sent.single()["token"])
        watch.answer()
        assertNull(watch.state.notice)
        watch.on(Event.AnswerAlert(key))
        assertEquals("tok-coming", watch.sent.last()["token"])
        watch.answer()
        assertEquals(true, watch.state.alerts.single().coming)
        assertEquals(NoticeKind.COMING, watch.state.notice?.kind)
        watch.on(Event.CloseAlert(key))
        assertTrue(watch.state.alerts.isEmpty())
    }

    @Test fun `the end of an SOS is good news, also for those who closed it`() {
        val watch = Watch().sosFrom().sosOver()
        assertEquals(AlertKind.SOS_OVER, watch.state.alerts.single().kind)
        assertEquals("Ayşe güvende", watch.state.alerts.single().title)
        assertEquals("Ayşe", watch.state.alerts.single().name)
        assertEquals(Feel.GOOD_NEWS, watch.felt.last())
        watch.on(Event.AlertEnded("sos:s-9"))
        assertEquals(1, watch.state.alerts.size) // the phone takes its notification away; the news stays a moment
        assertTrue(watch.pass(20_000).state.alerts.isEmpty())
        val closed = Watch().sosFrom().on(Event.CloseAlert("sos:s-9")).sosOver()
        assertEquals(AlertKind.SOS_OVER, closed.state.alerts.single().kind)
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
    }

    @Test fun `a question answered on the home screen does not ring later`() {
        val watch = Watch()
        watch.summary(question = watch.question()).on(Event.AnswerQuestion(false)).answer().checkin().checkin(level = 2)
        assertTrue(watch.state.alerts.isEmpty())
    }

    @Test fun `the safety timer counts from when it ran out`() {
        val watch = Watch().timer(startedAgo = 30_000)
        assertEquals(watch.now + 90_000, watch.state.alerts.single().until)
        val late = Watch().timer(startedAgo = 119_000)
        assertEquals(late.now + 10_000, late.state.alerts.single().until)
        watch.on(Event.AnswerAlert("timer:5"))
        assertEquals("tok-timer", watch.sent.single()["token"])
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
        assertTrue(watch.state.alerts.isEmpty())
    }

    @Test fun `signing out clears the wrist`() {
        val watch = Watch().checkin().summary(signedIn = false)
        assertTrue(watch.state.signedOut)
        assertNull(watch.state.family)
        assertTrue(watch.state.alerts.isEmpty())
    }

    @Test fun `a watch with nothing to do sleeps`() {
        val watch = Watch().summary()
        assertNull(Reducer.nextWake(watch.state))
        watch.on(startSos).answer()
        assertNull(Reducer.nextWake(watch.state))
    }

    private fun WatchState.stage() = emergency?.stage(phone)
}
