package online.fambrella.alert.board

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import online.fambrella.alert.Moment
import online.fambrella.alert.board.Alert.Kind
import online.fambrella.alert.board.Alert.Phase
import online.fambrella.alert.board.Alert.Reply
import online.fambrella.core.Envelope
import online.fambrella.core.LocPoint
import online.fambrella.core.obj
import online.fambrella.core.parseJsonObject
import online.fambrella.core.text

class AlertBoardTest {
    private var now = Moment(1, 0, 0)
    private var count = 0

    private fun envelope(type: String, data: String, priority: String = "critical", tag: String = "tag-${type}", id: String = "e${count++}") = Envelope.parse(
        """{"v":1,"id":"$id","type":"$type","priority":"$priority","notify":{"channel":"sos","title":"Başlık","body":"","tag":"$tag"},"data":$data}""",
    )!!

    private fun alert(type: String, data: String, priority: String = "critical", tag: String = "tag-$type") =
        assertNotNull(Alert.of(envelope(type, data, priority, tag), now))

    private fun siren(id: String = "s1", ringSec: Int = 60) = alert("siren.start", """{"sirenId":"$id","ringSec":$ringSec}""")
    private fun sos(id: String = "o1", more: String = "") = alert("sos.start", """{"sosId":"$id","kind":"sos"$more}""")

    private fun pass(board: AlertBoard, seconds: Int): AlertBoard {
        now += seconds * 1000L
        return board.at(now)
    }

    @Test fun `a siren rings for as long as the server says and then only shows`() {
        var board = AlertBoard().arrived(siren(ringSec = 30))
        assertEquals(Kind.Siren, board.sounding?.kind)
        assertEquals(30_000L, board.nextMs(now))
        board = pass(board, 30)
        assertNull(board.sounding)
        assertEquals("siren:s1", board.top?.key)
        board = pass(board, 600)
        assertNull(board.top)
    }

    @Test fun `the most urgent has the screen and the speaker, the others wait behind it`() {
        var board = AlertBoard().arrived(alert("checkin.ask", """{"checkinId":"c","level":2}""")).arrived(siren())
        assertEquals(Kind.Siren, board.top?.kind)
        board = board.arrived(sos()).arrived(alert("timer.due", """{"timerId":"t","graceSec":120}"""))
        assertEquals(Kind.Sos, board.top?.kind)
        assertEquals(Kind.Sos, board.sounding?.kind)
        assertEquals(listOf(Kind.Due, Kind.Siren, Kind.Question), board.behind.map { it.kind })
        board = board.arrived(Alert.crash(30, drill = false, now))
        assertEquals(Kind.Crash, board.top?.kind)
    }

    @Test fun `a second emergency does not pull the card away from the first`() {
        val board = AlertBoard().arrived(sos("o1")).arrived(sos("o2"))
        assertEquals("sos:o1", board.top?.key)
        assertEquals("sos:o2", board.answered("sos:o1", Alert.COMING, now).top?.key)
        assertEquals("sos:o2", board.picked("sos:o2").top?.key)
    }

    @Test fun `what is heard is what is seen`() {
        val board = pass(AlertBoard().arrived(siren("s1", ringSec = 10)), 10).arrived(siren("s2"))
        assertEquals("siren:s2", board.sounding?.key)
        assertEquals("siren:s2", board.top?.key)
        // But of two that ring none pulls the card away from the other.
        assertEquals("siren:s2", board.arrived(siren("s3")).top?.key)
    }

    @Test fun `an answered emergency keeps its card for the call and the way, an answered siren only for a call back`() {
        var board = AlertBoard().arrived(siren()).arrived(sos()).answered("sos:o1", Alert.COMING, now)
        assertEquals("siren:s1", board.top?.key)
        board = pass(board.answered("siren:s1", Alert.HERE, now), 2).replied("siren:s1", Reply.Delivered, now)
        assertEquals("siren:s1", pass(board, 19).top?.key)
        board = pass(board, 1)
        assertEquals("sos:o1", board.top?.key)
        assertEquals("sos:o1", pass(board, 300).top?.key)
        assertFalse(board["siren:s1"]!!.matters)
        assertTrue(board["sos:o1"]!!.matters)
    }

    @Test fun `an answer stays long enough to be read, bad news a little longer`() {
        fun after(id: String, reply: Reply, seconds: Int): Alert? {
            val board = AlertBoard().arrived(alert("checkin.ask", """{"checkinId":"c","level":2}""")).answered("question:c", id, now)
            return pass(board.replied("question:c", reply, now), seconds).top
        }
        assertNotNull(after("ok", Reply.Delivered, 2))
        assertNull(after("ok", Reply.Delivered, 3))
        assertNotNull(after("ok", Reply.Waiting, 7))
        assertNull(after("ok", Reply.Refused("Süre doldu"), 8))
        // It offers an SOS.
        assertNotNull(after(Alert.HELP, Reply.Delivered, 59))
    }

    @Test fun `the next round of a siren rings again, but not for somebody who has answered`() {
        var board = pass(AlertBoard().arrived(siren(ringSec = 60)), 61)
        assertNull(board.sounding)
        board = pass(board, 59).arrived(siren())
        assertNotNull(board.sounding)
        board = pass(board.answered("siren:s1", Alert.HERE, now), 120).arrived(siren())
        assertNull(board.sounding)
        assertNull(board.top)
    }

    @Test fun `what is over does not ring, even if the end arrives before the beginning`() {
        val siren = siren()
        var board = pass(AlertBoard().over("siren:s1", now), 5).arrived(siren)
        assertNull(board.sounding)
        board = AlertBoard().arrived(sos()).over("sos:o1", now).arrived(sos())
        assertNull(board.sounding)
        assertNull(board.top)
        assertNull(AlertBoard.parse(board.toJson()).arrived(sos()).sounding)
        assertNotNull(board.arrived(sos("o2")).sounding)
    }

    @Test fun `the same envelope twice is one`() {
        val siren = siren()
        val board = pass(AlertBoard().arrived(siren), 20).arrived(siren)
        assertEquals(1, board.alerts.size)
        assertEquals(40_000L, board.sounding?.ringLeftMs(now))
    }

    @Test fun `a silent SOS that is made loud rings, also for those who were already on their way`() {
        var board = AlertBoard().arrived(alert("sos.start", """{"sosId":"o1","kind":"silent"}""")).settled("sos:o1")
        board = board.arrived(sos("o1"))
        assertEquals("sos:o1", board.sounding?.key)
    }

    @Test fun `whoever is on the way hears it when the person in danger calls again`() {
        val board = AlertBoard().arrived(sos()).answered("sos:o1", Alert.COMING, now).arrived(sos())
        assertEquals("sos:o1", board.sounding?.key)
        assertEquals(true, board.top?.waits)
        assertNull(board.top?.answer)
    }

    @Test fun `a place without a name takes the old name away`() {
        val point = """{"at":"2026-12-30T18:42:00.000Z","lat":41.05,"lng":29.01,"accuracy":20}"""
        var board = AlertBoard().arrived(sos(more = ""","place":"Okul"""")).answered("sos:o1", Alert.COMING, now)
        assertEquals("Okul", board["sos:o1"]?.data?.text("place"))
        board = board.moved("sos:o1", parseJsonObject("""{"sosId":"o1","point":$point,"place":null}""")!!)
        assertNull(board["sos:o1"]?.data?.text("place"))
        assertEquals("sos", board["sos:o1"]?.data?.text("kind"))
        assertEquals(41.05, LocPoint.parse(board["sos:o1"]?.data?.obj("point"))?.lat)
        // It rings no louder for that, and an unknown one is ignored.
        assertNull(board.sounding)
        assertEquals(board, board.moved("sos:o9", parseJsonObject("{}")!!))
    }

    @Test fun `after a restart nothing is lost of what was there and of what is over`() {
        val before = AlertBoard().arrived(siren()).over("sos:o1", now).arrived(Alert.crash(30, drill = false, now))
        val board = AlertBoard().arrived(sos("o2")).joined(AlertBoard.parse(before.toJson()), hushed = false)
        assertEquals(setOf("sos:o2", "siren:s1", Alert.CRASH), board.alerts.map { it.key }.toSet())
        assertNull(board.arrived(sos("o1"))["sos:o1"])
        // During a silent SOS help is on its way already, and nothing may ring.
        val quiet = AlertBoard().joined(before, hushed = true)
        assertEquals(listOf("siren:s1"), quiet.alerts.map { it.key })
        assertNull(quiet.sounding)
    }

    @Test fun `next to the danger it comes without a sound`() {
        val board = AlertBoard().arrived(sos(more = ""","quiet":true"""))
        // On the other devices of the person it is only quiet.
        assertNotNull(board.inPublic().top)
        // Above the lock screen everybody can read, and the danger may stand next to a helper who is close by.
        val near = AlertBoard().arrived(sos(more = ""","quiet":true,"neutral":{"title":"Fambrella","body":"Yeni bir mesajın var"}"""))
        assertNotNull(near.top)
        assertNull(near.inPublic().top)
        assertEquals("sos:o2", near.arrived(sos(id = "o2")).inPublic().top?.key)
        assertNull(board.sounding)
        assertNotNull(board.top)
    }

    @Test fun `on another device of somebody who hides nothing rings, and everything is there`() {
        val calls = mapOf(
            "siren.start" to """{"sirenId":"s","ringSec":30,"quiet":true}""",
            "timer.alert" to """{"timerId":"t","quiet":true}""",
            "timer.due" to """{"timerId":"t","graceSec":120,"quiet":true}""",
            "checkin.ask" to """{"checkinId":"c","level":2,"quiet":true}""",
            "checkin.help" to """{"checkinId":"c","quiet":true}""",
        )
        for ((type, data) in calls) {
            val board = AlertBoard().arrived(alert(type, data))
            assertNull(board.sounding, type)
            assertNotNull(board.top, type)
        }
    }

    @Test fun `the safety timer from the server and from the phone itself are one alert`() {
        val board = AlertBoard()
            .arrived(alert("reminder.timer", """{"id":"r"}""", tag = "timer:t"))
            .arrived(alert("timer.due", """{"timerId":"t","okToken":"x","graceSec":120}""", tag = "timer:t"))
        assertEquals(1, board.alerts.size)
        assertEquals("timer.due", board.top?.message?.type)
    }

    @Test fun `the clock of the safety timer starts when the time was up, not when the message came`() {
        now = Moment(1, 0, java.time.Instant.parse("2026-12-30T20:00:40Z").toEpochMilli())
        val late = Envelope.parse(
            """{"v":1,"id":"d","type":"timer.due","priority":"critical","at":"2026-12-30T20:00:00.000Z",
               "notify":{"title":"Süre doldu","tag":"timer:t"},"data":{"timerId":"t","graceSec":120}}""",
        )!!
        assertEquals(80_000L, Alert.of(late, now)?.ringLeftMs(now))
        now += 600_000
        assertEquals(10_000L, Alert.of(late, now)?.ringLeftMs(now))
    }

    @Test fun `what is not urgent stays an ordinary notification`() {
        assertNull(Alert.of(envelope("checkin.ask", """{"checkinId":"c","level":1}""", "high"), now))
        assertNull(Alert.of(envelope("reminder.timer", """{"id":"r"}""", "high"), now))
        assertNull(Alert.of(envelope("place.arrived", "{}", "normal"), now))
    }

    @Test fun `a critical envelope of a kind we do not know is an emergency too`() {
        assertEquals(Kind.Help, Alert.of(envelope("something.new", "{}"), now)?.kind)
    }

    @Test fun `during a silent SOS nothing rings and nothing shows, and nothing comes up afterwards`() {
        var board = AlertBoard().arrived(siren()).arrived(Alert.crash(30, drill = false, now)).hushed()
        assertNull(board.sounding)
        assertNull(board[Alert.CRASH])
        assertNull(board.top)
        board = board.arrived(alert("timer.due", """{"timerId":"t"}"""), hushed = true)
        assertNull(board.sounding)
        assertNull(board.top)
        assertEquals(2, board.alerts.size)
    }

    @Test fun `turning the sound off is no answer`() {
        val board = AlertBoard().arrived(sos()).silenced("sos:o1")
        assertNull(board.sounding)
        assertTrue(board.top!!.waits)
    }

    @Test fun `it is still there after a restart`() {
        val board = AlertBoard().arrived(siren()).arrived(sos()).noticed("sos:o1")
            .answered("sos:o1", Alert.COMING, now).replied("sos:o1", Reply.Delivered, now)
        val again = AlertBoard.parse(board.toJson())
        assertEquals(board, again)
        assertEquals("siren:s1", again.sounding?.key)
        // The phone was off for a while: the time to ring is over.
        assertNull(again.at(Moment(2, 100, now.wallMs + 90_000)).sounding)
        assertEquals(AlertBoard(), AlertBoard.parse(null))
        // An answer that was still on its way waits in the queue of the core.
        val sending = AlertBoard().arrived(siren()).answered("siren:s1", Alert.HERE, now)
        assertEquals(Reply.Waiting, AlertBoard.parse(sending.toJson())["siren:s1"]?.answer?.reply)
    }

    @Test fun `a crash countdown leaves no card behind when the person says that all is well`() {
        val board = AlertBoard().arrived(Alert.crash(30, drill = true, now))
        assertEquals(30_000L, board.sounding?.ringLeftMs(now))
        assertFalse(board.without(Alert.CRASH).alerts.any())
    }

    @Test fun `only an answer ends the countdown after a crash, not the volume keys or the way back`() {
        val board = AlertBoard().arrived(Alert.crash(30, drill = false, now))
        assertEquals(board, board.silenced(Alert.CRASH))
        assertEquals(board, board.closed(Alert.CRASH))
    }

    @Test fun `an emergency is remembered until the server ends it, a siren for its three rounds`() {
        val board = pass(AlertBoard().arrived(sos()).arrived(siren()), 3600)
        assertEquals(listOf("sos:o1"), board.alerts.map { it.key })
        assertTrue(pass(board, 12 * 3600).alerts.isEmpty())
    }

    @Test fun `ringing has an end even if the server asks for hours`() {
        assertEquals(180_000L, siren(ringSec = 9999).ringMs)
        assertEquals(Phase.Ringing, siren(ringSec = 0).phase)
    }
}
