package online.fambrella.wear.platform

import android.app.Application
import android.content.Context
import androidx.test.core.app.ApplicationProvider
import java.util.UUID
import online.fambrella.watchlink.Question
import online.fambrella.watchlink.SosKind
import online.fambrella.watchlink.Summary
import online.fambrella.watchlink.WatchLink
import online.fambrella.watchlink.helpSosId
import online.fambrella.wear.core.Effect
import online.fambrella.wear.core.Event
import online.fambrella.wear.core.Phone
import online.fambrella.wear.core.Reducer
import online.fambrella.wear.core.WatchState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The battery is empty in the middle of a call for help. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [37], application = Application::class)
class StoreTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val store = Store(context)
    private val reducer = Reducer { UUID.randomUUID().toString() }
    private var now = 1_798_621_860_000L
    private var state = WatchState()
    private val sent = mutableListOf<Effect.Send>()

    private fun on(event: Event) {
        val (after, effects) = reducer.step(state, event, now)
        store.save(state, after)
        state = after
        sent += effects.filterIsInstance<Effect.Send>()
    }

    private fun restart() {
        state = Store(context).load()
    }

    @Test
    fun `an SOS survives and is sent again`() {
        on(Event.PhoneChanged(Phone.CONNECTED))
        on(Event.StartSos(SosKind.SOS))
        restart()
        val emergency = state.emergency
        assertNotNull(emergency)
        assertTrue("the first attempt may have reached the phone", emergency!!.left)
        assertEquals("but nobody waits for its end any more", 0, emergency.inFlight)
        now += 60_000
        on(Event.PhoneChanged(Phone.CONNECTED))
        assertEquals(listOf(WatchLink.SOS_START, WatchLink.SOS_START), sent.map { it.path })
        assertEquals("one emergency, one id", 1, sent.map { it.json }.distinct().size)
    }

    @Test
    fun `a Yardım lazım that waits for its answer survives, a tap on İyiyim does not`() {
        val question = Question("c-1", "m-ayse", "Ayşe", "2026-12-30T09:10:00Z", "ok-1", "help-1")
        on(Event.PhoneChanged(Phone.CONNECTED))
        on(Event.SummaryArrived(Summary("2026-12-30T09:11:00Z", question = question)))
        on(Event.AskHowAreYou("m-ayse"))
        on(Event.AnswerQuestion(help = true))
        restart()
        assertEquals(listOf("help-1"), state.requests.map { it.help })
        now += 60_000
        on(Event.Tick)
        assertEquals(helpSosId("help-1"), state.emergency?.id)
    }

    @Test
    fun `what another version has written is no reason to fail`() {
        val prefs = context.getSharedPreferences("watch", Context.MODE_PRIVATE)
        for (odd in listOf("{\"summary\":7}", "[", "")) {
            prefs.edit().putString("state", odd).commit()
            assertEquals(WatchState(), store.load())
        }
    }
}
