package online.fambrella.alert.ui

import android.os.SystemClock
import android.view.View
import android.widget.TextView
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import online.fambrella.alert.board.Alert
import online.fambrella.alert.board.AlertBoard
import online.fambrella.alert.card.Around
import online.fambrella.alert.card.Card
import online.fambrella.alert.card.Cards
import online.fambrella.alert.card.Press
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
        check(view, name) { it is SosRing }
        assertEquals(card.ownSos, ring(view) != null, "$name: the way to the own SOS")
        ring(view)?.let { apart(it, view, name) }
        return view
    }

    private fun children(view: CardView) = (0 until view.childCount).map(view::getChildAt)

    private fun ring(view: CardView) = children(view).filterIsInstance<SosRing>().singleOrNull()

    /** In the corner where the page ends, large enough, and nothing below or beside it is touched. */
    private fun Glass.apart(ring: View, view: CardView, name: String) {
        assertTrue(ring.width >= look.px(48f) && ring.height >= look.px(48f), "$name: SOS is too small to press")
        assertTrue(if (rtl) ring.right < view.width / 2 else ring.left > view.width / 2, "$name: SOS stands on the wrong side")
        for (other in children(view).filter { it !== ring && it.visibility == View.VISIBLE && it.height > 0 }) {
            assertFalse(other.left < ring.right && ring.left < other.right && other.top < ring.bottom && ring.top < other.bottom, "$name: under the way to the own SOS")
        }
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

    @Test fun `passing minutes and other alerts leave the buttons under the finger`() = with(Glass()) {
        val first = of(Samples.alert(Samples.sos(), now))
        val view = card(first, "alarm")
        val buttons = children(view).filterIsInstance<WideButton>()
        view.show(first.copy(line = "Okul · 3 dakika önce", behind = Card.Behind("siren:x", null, "Mehmet seni arıyor", 0)), { _, _, _ -> }) {}
        check(hold(view), "alarm") { it is SosRing }
        assertEquals(buttons, children(view).filterIsInstance<WideButton>())
        assertEquals("Okul · 3 dakika önce", children(view).filterIsInstance<TextView>()[1].text.toString())
        assertEquals("Mehmet seni arıyor", children(view).first { it.isClickable }.contentDescription.toString())
        view.show(first, { _, _, _ -> }) {}
        assertEquals(buttons.size + 4, view.childCount)
    }

    @Test fun `long names and long words are never broken`() {
        for ((lang, scale) in listOf("tr" to 1f, "de" to 1.3f, "tr" to 2f)) with(Glass(lang, textScale = scale)) {
            card(of(Samples.alert(Samples.sos("Büyükanneannem Nermin yardım istiyor"), now)), "alarm-long-$lang-$scale")
            card(of(Samples.alert(Samples.siren("Maximilian-Alexander seni arıyor"), now)), "siren-long-$lang-$scale")
            val board = AlertBoard().arrived(Samples.alert(Samples.siren("Büyükanneannem Nermin seni arıyor"), now)).arrived(Samples.alert(Samples.sos(), now))
            val view = card(Cards(context).top(board, around)!!, "behind-long-$lang-$scale")
            assertTrue((0 until view.childCount).map(view::getChildAt).all { it.visibility != View.INVISIBLE }, "there is room for the one that waits")
        }
    }

    @Test fun `another alert waits under the arch`() = with(Glass()) {
        val board = AlertBoard().arrived(Samples.alert(Samples.siren(), now)).arrived(Samples.alert(Samples.sos(), now))
        val card = Cards(context).top(board, around)!!
        assertEquals("siren:r-1", card.behind?.key)
        card(card, "alarm-and-siren")
        Unit
    }

    @Test fun `whoever is with the one who calls gets to their own SOS, whoever is asked themselves has an answer for it`() {
        for (lang in listOf("tr", "en", "ar")) with(Glass(lang)) {
            for ((name, about) in mapOf("sos" to Samples.sos(), "silent" to Samples.silent(), "siren" to Samples.siren())) {
                val view = card(of(Samples.alert(about, now)), "ring-$name-$lang")
                val ring = ring(view)!!
                assertTrue(ring.contentDescription.contains("SOS"))
                var pressed: Press? = null
                view.show(of(Samples.alert(about, now)).copy(title = "x"), { _, _, _ -> }) { pressed = it }
                hold(view)
                assertTrue(ring(view)!!.performClick())
                assertEquals(Press.OwnSos, pressed)
            }
            for (own in listOf(of(Samples.alert(Samples.question(), now)), of(Samples.alert(Samples.due(), now)), of(Samples.alert(Samples.timer(), now)), of(Alert.crash(30, drill = false, now)))) {
                assertFalse(own.ownSos)
            }
        }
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
