package online.fambrella.alert.ui

import android.os.SystemClock
import kotlin.test.Test
import kotlin.test.assertEquals
import online.fambrella.alert.board.Alert
import online.fambrella.alert.board.AlertBoard
import online.fambrella.alert.card.Around
import online.fambrella.alert.card.Card
import online.fambrella.alert.card.Cards
import online.fambrella.alert.card.Samples
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

/** Every card as it looks, in `build/shots`, and that nothing on it is cut off or too small to press. */
@RunWith(RobolectricTestRunner::class)
class CardShotsTest {
    private val now get() = Samples.now(SystemClock.elapsedRealtime())
    private val around get() = Around(now, "112", Samples.members)

    private fun Glass.card(card: Card, name: String): CardView {
        val view = CardView(context, look)
        view.insetTop = look.px(28f)
        view.insetBottom = look.px(24f)
        view.show(card, { _, _, _ -> }) {}
        hold(view)
        photograph(view, name)
        check(view, name)
        return view
    }

    private fun Glass.of(alert: Alert) = Cards(context).of(alert, around)

    @Test fun `every card in Turkish, light and dark`() {
        for (dark in listOf(false, true)) with(Glass(dark = dark)) {
            val end = if (dark) "-dark" else ""
            card(of(Samples.alert(Samples.sos(), now)), "alarm$end")
            card(of(Samples.alert(Samples.silent(), now)), "silent-alarm$end")
            card(of(Samples.alert(Samples.siren(), now)), "siren-alarm$end")
            card(of(Samples.alert(Samples.question(), now)), "question$end")
            card(of(Samples.alert(Samples.question("İyi misin?", "Bugün hiç hareket görmedik", null), now)), "inactive$end")
            card(of(Samples.alert(Samples.due(), now + 18_000).copy(since = now + -18_000)), "timer-due$end")
            card(of(Samples.alert(Samples.timer(), now)), "timer-alert$end")
            card(of(Samples.alert(Samples.help(), now)), "help$end")
            card(of(Alert.crash(30, drill = false, now + -6000)), "crash$end")
        }
    }

    @Test fun `in every language`() {
        for (lang in listOf("en", "fr", "de", "es", "pt", "ar")) with(Glass(lang)) {
            card(of(Alert.crash(30, drill = false, now + -6000)), "crash-$lang")
            card(of(Samples.alert(Samples.silent(), now)), "silent-alarm-$lang")
            card(of(Samples.alert(Samples.sos(), now)), "alarm-$lang")
            card(of(Samples.alert(Samples.due(), now)), "timer-due-$lang")
        }
    }

    @Test fun `with large letters and on a small screen everything can still be read and pressed`() {
        for (scale in listOf(1.3f, 2f)) with(Glass("de", textScale = scale)) {
            card(of(Samples.alert(Samples.sos(), now)), "alarm-large-$scale")
            card(of(Alert.crash(30, drill = false, now)), "crash-large-$scale")
            card(of(Samples.alert(Samples.due(), now)), "timer-due-large-$scale")
        }
        with(Glass(width = 320, height = 480)) {
            card(of(Samples.alert(Samples.sos(), now)), "alarm-small")
            card(of(Samples.alert(Samples.due(), now)), "timer-due-small")
            card(of(Alert.crash(30, drill = false, now)), "crash-small")
        }
        with(Glass(width = 1280, height = 800)) { card(of(Samples.alert(Samples.sos(), now)), "alarm-tablet") }
    }

    @Test fun `another alert waits under the arch`() = with(Glass()) {
        val board = AlertBoard().arrived(Samples.alert(Samples.siren(), now)).arrived(Samples.alert(Samples.sos(), now))
        val card = Cards(context).top(board, around)!!
        assertEquals("siren:r-1", card.behind?.key)
        card(card, "alarm-and-siren")
        Unit
    }

    @Test fun `after the answer`() = with(Glass()) {
        fun after(alert: Alert, id: String, reply: Alert.Reply) =
            of(alert.copy(phase = Alert.Phase.Answered, answer = Alert.Answer(id, reply, now)))
        val siren = Samples.alert(Samples.siren(), now)
        card(after(siren, Alert.HERE, Alert.Reply.Sending), "siren-sending")
        card(after(siren, Alert.HERE, Alert.Reply.Delivered), "siren-answered")
        card(after(siren, Alert.HERE, Alert.Reply.Waiting), "siren-offline")
        card(after(Samples.alert(Samples.question(), now), Alert.HELP, Alert.Reply.Delivered), "help-sent")
        val sos = Samples.alert(Samples.sos(), now)
        card(after(sos, Alert.COMING, Alert.Reply.Delivered), "alarm-coming")
        card(after(sos, Alert.COMING, Alert.Reply.Refused("SOS bitti")), "alarm-too-late")
        Unit
    }
}
