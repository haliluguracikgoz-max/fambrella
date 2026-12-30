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
import online.fambrella.core.Envelope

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
        assertEquals("sos:o2", board.answered("sos:o1").top?.key)
        assertEquals("sos:o2", board.picked("sos:o2").top?.key)
    }

    @Test fun `an answered emergency keeps its card for the call and the way, an answered siren goes`() {
        val board = AlertBoard().arrived(siren()).arrived(sos()).answered("sos:o1")
        assertEquals("siren:s1", board.top?.key)
        assertEquals("sos:o1", board.answered("siren:s1").top?.key)
        assertNull(AlertBoard().arrived(siren()).answered("siren:s1").top)
    }

    @Test fun `the next round of a siren rings again, but not for somebody who has answered`() {
        var board = pass(AlertBoard().arrived(siren(ringSec = 60)), 61)
        assertNull(board.sounding)
        board = pass(board, 59).arrived(siren())
        assertNotNull(board.sounding)
        board = board.answered("siren:s1").arrived(siren())
        assertNull(board.sounding)
        assertNull(board.top)
    }

    @Test fun `the same envelope twice is one`() {
        val siren = siren()
        val board = pass(AlertBoard().arrived(siren), 20).arrived(siren)
        assertEquals(1, board.alerts.size)
        assertEquals(40_000L, board.sounding?.ringLeftMs(now))
    }

    @Test fun `a silent SOS that is made loud rings, also for those who were already on their way`() {
        var board = AlertBoard().arrived(alert("sos.start", """{"sosId":"o1","kind":"silent"}""")).answered("sos:o1")
        board = board.arrived(sos("o1"))
        assertEquals("sos:o1", board.sounding?.key)
    }

    @Test fun `next to the danger it comes without a sound`() {
        val board = AlertBoard().arrived(sos(more = ""","quiet":true"""))
        assertNull(board.sounding)
        assertNotNull(board.top)
    }

    @Test fun `the safety timer from the server and from the phone itself are one alert`() {
        val board = AlertBoard()
            .arrived(alert("reminder.timer", """{"id":"r"}""", tag = "timer:t"))
            .arrived(alert("timer.due", """{"timerId":"t","okToken":"x","graceSec":120}""", tag = "timer:t"))
        assertEquals(1, board.alerts.size)
        assertEquals("timer.due", board.top?.message?.type)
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
        var board = AlertBoard().arrived(siren()).hushed()
        assertNull(board.sounding)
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
        val board = AlertBoard().arrived(siren()).arrived(sos()).answered("sos:o1")
        val again = AlertBoard.parse(board.toJson())
        assertEquals(board, again)
        assertEquals("siren:s1", again.sounding?.key)
        // The phone was off for a while: the time to ring is over.
        assertNull(again.at(Moment(2, 100, now.wallMs + 90_000)).sounding)
        assertEquals(AlertBoard(), AlertBoard.parse(null))
    }

    @Test fun `a crash countdown leaves no card behind when the person says that all is well`() {
        val board = AlertBoard().arrived(Alert.crash(30, drill = true, now))
        assertEquals(30_000L, board.sounding?.ringLeftMs(now))
        assertNull(board.answered(Alert.CRASH).top)
        assertFalse(board.over(Alert.CRASH).alerts.any())
    }

    @Test fun `ringing has an end even if the server asks for hours`() {
        assertEquals(180_000L, siren(ringSec = 9999).ringMs)
        assertEquals(Phase.Ringing, siren(ringSec = 0).phase)
    }
}
