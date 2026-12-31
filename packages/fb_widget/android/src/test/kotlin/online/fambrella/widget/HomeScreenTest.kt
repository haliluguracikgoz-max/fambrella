package online.fambrella.widget

import android.app.Application
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import android.os.Bundle
import android.os.Looper
import android.os.PowerManager
import android.os.UserManager
import android.util.SizeF
import android.view.View
import android.view.ViewGroup
import android.widget.RemoteViews
import java.time.Duration
import java.util.TimeZone
import kotlin.coroutines.CoroutineContext
import kotlin.test.assertContains
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.job
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import online.fambrella.core.ActivityKind
import online.fambrella.core.Delivery
import online.fambrella.core.DeviceSession
import online.fambrella.core.LinkState
import online.fambrella.core.QueueResult
import online.fambrella.core.SosKind
import online.fambrella.core.SosStage
import online.fambrella.widget.Samples.question
import online.fambrella.widget.Samples.sos
import org.junit.After
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadow.api.Shadow

/** The three widgets on a home screen, and when they are drawn. */
@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [37], shadows = [Launcher::class])
internal class HomeScreenTest {
    private val context: Application = RuntimeEnvironment.getApplication()
    private val manager = context.getSystemService(AppWidgetManager::class.java)
    private val launcher: Launcher = Shadow.extract(manager)
    private val alert = FakeAlert()
    private lateinit var core: FakeCore
    private lateinit var life: Job

    private val zone = TimeZone.getDefault()

    @Before
    fun before() = TimeZone.setDefault(TimeZone.getTimeZone("Europe/Istanbul"))

    @After
    fun after() {
        TimeZone.setDefault(zone)
        Dispatchers.resetMain()
    }

    private fun test(block: suspend TestScope.() -> Unit) = runTest {
        Dispatchers.setMain(StandardTestDispatcher(testScheduler))
        core = FakeCore(context, process()) { Samples.now.plusMillis(currentTime) }.also { it.ports.alert = alert }
        launcher.setAllowedToBindAppWidgets(true)
        place(FAMILY, FbFamilyWidget::class.java, SizeF(336f, 212f))
        place(OK, FbOkWidget::class.java, SizeF(152f, 152f))
        place(SOS, FbSosWidget::class.java, SizeF(152f, 152f))
        block()
    }

    private fun place(id: Int, provider: Class<*>, vararg sizes: SizeF) {
        val options = Bundle().apply { putParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES, arrayListOf(*sizes)) }
        check(manager.bindAppWidgetIdIfAllowed(id, ComponentName(context, provider), options))
    }

    private fun TestScope.home() = HomeScreen(context, core).also {
        it.start()
        settle()
    }

    private fun TestScope.process(): CoroutineScope {
        life = Job(backgroundScope.coroutineContext.job)
        return CoroutineScope(backgroundScope.coroutineContext + life)
    }

    /** Android has ended the process and starts it again. Then every widget is drawn, and that must not show. */
    private fun TestScope.restart(): HomeScreen {
        life.cancel()
        runCurrent()
        core = core.restarted(process())
        drawn()
        return home().also { assertEquals(listOf(FAMILY, OK, SOS), drawn()) }
    }

    private fun TestScope.settle(ms: Long = 500) {
        advanceTimeBy(ms)
        runCurrent()
    }

    private fun screen(on: Boolean) {
        shadowOf(context.getSystemService(PowerManager::class.java)).turnScreenOn(on)
        if (on) context.sendBroadcast(Intent(Intent.ACTION_SCREEN_ON))
        shadowOf(Looper.getMainLooper()).idle()
    }

    /** What was drawn since the last time. */
    private fun drawn(): List<Int> = launcher.drawn.toList().also { launcher.drawn.clear() }

    /** What opens when everything is tapped that opens something. */
    private fun opens(id: Int): List<String> {
        fun View.all(): List<View> = listOf(this) + ((this as? ViewGroup)?.let { g -> (0 until g.childCount).flatMap { g.getChildAt(it).all() } }.orEmpty())
        return launcher.getViewFor(id).all().filter { it.hasOnClickListeners() }.mapNotNull {
            it.performClick()
            shadowOf(context).nextStartedActivity?.run { dataString ?: action }
        }
    }

    /** What somebody hears who cannot see it. */
    private fun said(id: Int): List<String> {
        fun View.all(): List<String> = when {
            visibility != View.VISIBLE -> emptyList()
            else -> listOfNotNull(contentDescription?.toString()?.replace('\u00A0', ' ')) + ((this as? ViewGroup)?.let { g -> (0 until g.childCount).flatMap { g.getChildAt(it).all() } }.orEmpty())
        }
        return launcher.getViewFor(id).all()
    }

    private fun says(id: Int, text: String) = said(id).let { assertTrue(text in it, "\"$text\" is not in $it") }

    @Test
    fun `everything stands there as soon as the phone runs, and is drawn once`() = test {
        home()
        assertEquals(listOf(FAMILY, OK, SOS), drawn())
        assertEquals(listOf("Aile", "Mehmet: İş, 4 saattir", "Zeynep: Okul, 45 dakikadır", "İyiyim", "SOS, acil durum butonu"), said(FAMILY))
        assertEquals(listOf("İyiyim"), said(OK))
        assertEquals(listOf("SOS, acil durum butonu"), said(SOS))
    }

    @Test
    fun `only what has changed is drawn again`() = test {
        home()
        drawn()
        core.link.value = LinkState(connected = true, since = Samples.now, heardAt = core.now())
        settle()
        assertEquals(emptyList(), drawn())
        core.config.value = Samples.config(Samples.mehmet, Samples.zeynep.with(place = "Ev", since = 0))
        settle()
        assertEquals(listOf(FAMILY), drawn())
        says(FAMILY, "Zeynep: Ev, az önce")
    }

    @Test
    fun `the times go on while the screen is on, and rest while it is off`() = test {
        home()
        drawn()
        settle(Duration.ofMinutes(12).toMillis())
        // Every five minutes are enough for a glance.
        assertEquals(listOf(FAMILY, FAMILY), drawn())
        says(FAMILY, "Zeynep: Okul, 55 dakikadır")
        screen(on = false)
        // The one that was being waited for.
        settle(Duration.ofMinutes(4).toMillis())
        drawn()
        settle(Duration.ofHours(2).toMillis())
        assertEquals(emptyList(), drawn())
        screen(on = true)
        settle()
        assertEquals(listOf(FAMILY), drawn())
    }

    @Test
    fun `a press says that it is being sent, then that it has arrived, and goes back`() = test {
        val home = home()
        val press = launch { home.press(null) }
        settle()
        assertEquals("Gönderiliyor", said(OK).single())
        says(FAMILY, "Gönderiliyor")
        core.answer.complete(Delivery.Delivered(null))
        settle()
        assertEquals("Gönderildi", said(OK).single())
        settle(5_000)
        assertEquals("İyiyim", said(OK).single())
        assertTrue(press.isCompleted)
        assertEquals(listOf("ok"), core.sent)
    }

    @Test
    fun `an answer takes the question away`() = test {
        core.config.value = Samples.config(Samples.mehmet) { question(Samples.mehmet) }
        val home = home()
        assertEquals(listOf("Mehmet: Nasılsın?, İyiyim"), said(OK))
        says(FAMILY, "Yardım lazım")
        core.answer.complete(Delivery.Delivered(null))
        launch { home.press(Answer("c-1", "help-1", help = true)) }
        settle(6_000)
        assertEquals(listOf("help-1 as help"), core.sent)
        says(FAMILY, "SOS, acil durum butonu")
        assertEquals(listOf("İyiyim"), said(OK))
    }

    @Test
    fun `an I am OK from before a restart still waits, and arrives`() = test {
        core.pending = true
        home()
        val waiting = said(OK).single()
        assertTrue(waiting != "İyiyim" && waiting != "Gönderildi", waiting)
        core.results.emit(QueueResult("/device/ok", "ok", Delivery.Delivered(null)))
        settle()
        assertEquals("Gönderildi", said(OK).single())
    }

    @Test
    fun `only a press is a sign of life, never that something was drawn, came or was asked`() = test {
        val home = home()
        core.config.value = Samples.config(Samples.mehmet, Samples.zeynep.with(since = 45)) { question(Samples.mehmet) }
        core.envelopes.emit(Samples.call(Samples.can))
        home.refresh()
        screen(on = false)
        screen(on = true)
        settle(Duration.ofHours(2).toMillis())
        assertEquals(emptyList(), core.used)
        val again = restart()
        assertEquals(emptyList(), core.used)
        core.answer.complete(Delivery.Delivered(null))
        again.press(Answer("c-1", "ok-1", help = false))
        assertEquals(listOf(ActivityKind.Answer), core.used)
        // Without a question it is no answer. The core counts that press itself.
        again.press(null)
        assertEquals(listOf(ActivityKind.Answer), core.used)
    }

    // ---------------------------------------------------------------- the licence is over

    @Test
    fun `when the licence ends they say so, also after a restart, and after paying everything is back`() = test {
        home()
        drawn()
        val before = listOf(FAMILY, OK, SOS).map(::said)
        core.config.value = Samples.off()
        settle()
        assertEquals(setOf(FAMILY, OK), drawn().toSet())
        val off = listOf(listOf("Fambrella kapalı, Ailen seni göremez", "Yeniden aç", "SOS, acil durum butonu"), listOf("Fambrella kapalı"), listOf("SOS, acil durum butonu"))
        assertEquals(off, listOf(FAMILY, OK, SOS).map(::said))
        assertEquals(listOf("fambrella://licence", "fambrella://licence", HOLD), opens(FAMILY))
        assertEquals(listOf("fambrella://licence"), opens(OK))
        assertEquals(listOf(HOLD), opens(SOS))
        restart()
        assertEquals(off, listOf(FAMILY, OK, SOS).map(::said))
        core.config.value = Samples.config(Samples.mehmet, Samples.zeynep.with(since = 45))
        settle()
        assertEquals(before, listOf(FAMILY, OK, SOS).map(::said))
    }

    @Test
    fun `while Fambrella is off no I am OK is sent, whatever is still on the glass`() = test {
        val home = home()
        core.config.value = Samples.off()
        home.press(null)
        assertEquals(emptyList(), core.sent)
        assertEquals("Fambrella kapalı", said(OK).single())
    }

    @Test
    fun `where emergencies are closed the red buttons call the number, and SOS is back after paying`() = test {
        core.looksPaused.value = true
        core.config.value = Samples.off(alarms = false)
        home()
        assertEquals("110 aranır. Ailene haber gitmez.", said(SOS).single())
        assertEquals(listOf("Fambrella kapalı, Ailen seni göremez", "Yeniden aç", "110 aranır. Ailene haber gitmez."), said(FAMILY))
        core.config.value = Samples.config(Samples.mehmet)
        core.looksPaused.value = false
        settle()
        assertEquals("SOS, acil durum butonu", said(SOS).single())
    }

    @Test
    fun `the SOS of somebody else shows while Fambrella is off, also after a restart, and is gone when it is over`() = test {
        core.config.value = Samples.off()
        home()
        drawn()
        core.envelopes.emit(Samples.call(Samples.can, kind = "silent"))
        core.envelopes.emit(Samples.call(Samples.mehmet, quiet = true))
        settle()
        assertEquals(emptyList(), drawn())
        core.envelopes.emit(Samples.call(Samples.zeynep, minutes = 3))
        settle()
        says(FAMILY, "Zeynep: SOS, 14:02")
        assertContains(opens(FAMILY), "fambrella://sos/s-m-zeynep?family=f-1")
        restart()
        says(FAMILY, "Zeynep: SOS, 14:02")
        core.envelopes.emit(Samples.call(Samples.zeynep, type = "sos.end"))
        settle()
        assertEquals("Fambrella kapalı, Ailen seni göremez", said(FAMILY).first())
        restart()
        assertEquals("Fambrella kapalı, Ailen seni göremez", said(FAMILY).first())
    }

    @Test
    fun `an SOS that nobody ends does not stand there for ever`() = test {
        core.config.value = Samples.off()
        home()
        core.envelopes.emit(Samples.call(Samples.zeynep))
        settle(Duration.ofHours(11).toMillis())
        says(FAMILY, "Zeynep: SOS, 14:05")
        settle(Duration.ofHours(1).toMillis())
        assertEquals("Fambrella kapalı, Ailen seni göremez", said(FAMILY).first())
    }

    @Test
    fun `nothing is drawn before all parts of the app are there to say whether an SOS runs`() = test {
        val later = mutableListOf<Runnable>()
        Dispatchers.setMain(object : CoroutineDispatcher() {
            override fun dispatch(context: CoroutineContext, block: Runnable) {
                later += block
            }
        })
        alert.runs(SosKind.Sos)
        core.ports.alert = null
        home()
        assertEquals(emptyList(), drawn())
        core.ports.alert = alert
        later.forEach { it.run() }
        settle()
        assertEquals("SOS açık", said(SOS).single())
    }

    @Test
    fun `whoever signs out during their own SOS still finds it, and nothing of the family`() = test {
        home()
        alert.runs(SosKind.Sos)
        core.leave()
        settle()
        assertEquals("SOS açık", said(SOS).single())
        assertEquals(listOf("Ailen burada görünür", "SOS açık"), said(FAMILY))
        assertEquals("Giriş yap", said(OK).single())
        alert.isOver()
        core.session.value = null
        core.leaving.value = false
        settle()
        assertEquals("110 aranır. Ailene haber gitmez.", said(SOS).single())
    }

    // ---------------------------------------------------------------- a silent SOS

    /** All that stands on the three widgets. */
    private fun all() = listOf(FAMILY, OK, SOS).map(::said)

    @Test
    fun `whoever signs out during a silent one looks signed out, and nothing of the others stays on the phone`() = test {
        home()
        core.config.value = Samples.config(Samples.mehmet, Samples.zeynep.with(state = "sos")) { sos(Samples.zeynep, 0, kind = "silent") }
        core.envelopes.emit(Samples.call(Samples.mehmet))
        settle()
        assertEquals(setOf("glance", "widget"), core.storage.files.keys)
        alert.runs(SosKind.Silent)
        core.leave()
        settle()
        assertEquals(listOf("Ailen burada görünür", "Giriş yap", "110 aranır. Ailene haber gitmez."), said(FAMILY))
        assertEquals("110 aranır. Ailene haber gitmez.", said(SOS).single())
        assertEquals(emptySet(), core.storage.files.keys)
    }

    @Test
    fun `a stopped protection goes on looking stopped during an own silent SOS, after it, and after a restart in it`() = test {
        core.looksPaused.value = true
        home()
        val before = all()
        assertEquals("Koruma kapalı", before.first().first())
        drawn()
        alert.runs(SosKind.Silent, SosStage.Sending)
        core.link.value = LinkState(connected = true, since = core.now(), heardAt = core.now())
        core.config.value = Samples.config(Samples.mehmet.with(place = "Ev", since = 0), Samples.zeynep)
        settle(60_000)
        assertEquals(emptyList(), drawn())
        restart()
        assertEquals(before, all())
        alert.isOver()
        settle(600_000)
        assertEquals(emptyList(), drawn())
        core.looksPaused.value = false
        settle()
        says(FAMILY, "Mehmet: Ev, 10 dakikadır")
    }

    @Test
    fun `who stops the protection during an own silent SOS sees that at once, and nothing when it is over`() = test {
        home()
        alert.runs(SosKind.Silent)
        settle()
        drawn()
        core.looksPaused.value = true
        settle()
        assertEquals("Koruma kapalı", said(FAMILY).first())
        val stopped = all()
        drawn()
        core.link.value = LinkState(connected = true, since = core.now(), heardAt = core.now())
        core.config.value = Samples.config(Samples.mehmet.with(place = "Park", since = 0), Samples.zeynep)
        settle(60_000)
        alert.isOver()
        settle(600_000)
        assertEquals(emptyList(), drawn())
        restart()
        assertEquals(stopped, all())
    }

    @Test
    fun `a question that comes during an own silent SOS waits, and shows when the widgets are drawn for another reason`() = test {
        home()
        drawn()
        alert.runs(SosKind.Silent)
        val asked = Samples.config(Samples.mehmet, Samples.zeynep.with(since = 45)) { question(Samples.zeynep, minutes = -1) }
        settle(60_000)
        core.config.value = asked
        settle(30_000)
        alert.isOver()
        settle(170_000)
        assertEquals(emptyList(), drawn().filter { it != FAMILY })
        assertTrue(said(FAMILY).none { "Nasılsın" in it })
        // Three minutes are over, and nothing happens in that second. "45 dakikadır" gets a new number a little later.
        drawn()
        settle(20_000)
        assertEquals(emptyList(), drawn())
        settle(20_000)
        assertEquals(setOf(FAMILY, OK), drawn().toSet())
        says(FAMILY, "Zeynep: Nasılsın?")
    }

    @Test
    fun `an alarm of somebody else shows at once during an own silent SOS, also while Fambrella is off`() = test {
        home()
        alert.runs(SosKind.Silent)
        settle()
        core.config.value = Samples.config(Samples.mehmet.with(state = "sos"), Samples.zeynep.with(since = 45)) { sos(Samples.mehmet, 0) }
        settle()
        says(FAMILY, "Mehmet: SOS, 14:05")
        assertEquals("SOS, acil durum butonu", said(SOS).single())
        core.config.value = Samples.off()
        core.envelopes.emit(Samples.call(Samples.zeynep))
        settle()
        says(FAMILY, "Zeynep: SOS, 14:05")
        assertEquals("SOS, acil durum butonu", said(SOS).single())
    }

    @Test
    fun `it shows at once on a phone whose protection is stopped, too, and goes some minutes after the silent SOS`() = test {
        core.looksPaused.value = true
        home()
        val before = said(FAMILY)
        // One that came before says nothing: nobody hears when it is over.
        core.envelopes.emit(Samples.call(Samples.can))
        settle()
        assertEquals(before, said(FAMILY))
        core.envelopes.emit(Samples.call(Samples.can, type = "sos.end"))
        alert.runs(SosKind.Silent)
        settle()
        assertEquals(before, said(FAMILY))
        core.envelopes.emit(Samples.call(Samples.zeynep))
        settle()
        says(FAMILY, "Zeynep: SOS, 14:05")
        alert.isOver()
        settle(60_000)
        says(FAMILY, "Zeynep: SOS, 14:05")
        settle(180_000)
        core.link.value = LinkState(connected = false, since = core.now(), heardAt = core.now())
        settle()
        assertEquals(before, said(FAMILY))
    }

    @Test
    fun `what stood there before an own silent SOS does not disappear because of it`() = test {
        core.config.value = Samples.config(Samples.mehmet.with(state = "sos"), Samples.zeynep.with(since = 45)) {
            question(Samples.zeynep)
            sos(Samples.mehmet, 3)
        }
        home()
        drawn()
        alert.runs(SosKind.Silent)
        settle()
        alert.isOver()
        settle()
        assertEquals(emptyList(), drawn())
    }

    @Test
    fun `of a silent SOS of somebody else nothing shows, however they looked before`() = test {
        // What the server sends as soon as they are in danger: more than they share otherwise.
        val open = { m: Samples.Member -> m.with(state = "sos", place = "Park", since = 0, seen = 0, battery = 40) }
        for (before in listOf(
            Samples.zeynep.with(since = 45), Samples.zeynep.with(place = null, since = null, seen = 20), Samples.nermin, Samples.zeynep.with(state = "hidden", place = null, seen = null),
            Samples.zeynep.with(state = "paused", place = null, seen = 90), Samples.zeynep.with(state = "paused", place = null, seen = 90, off = true),
            Samples.zeynep.with(state = "unreachable", seen = 52), Samples.zeynep.with(state = "off", seen = 200),
        )) {
            life.cancel()
            runCurrent()
            val began = core.now()
            core = FakeCore(context, process()) { Samples.now.plusMillis(currentTime - Duration.between(Samples.now, began).toMillis()) }.also { it.ports.alert = alert }
            val others = arrayOf(Samples.mehmet, Samples.can)
            core.config.value = Samples.config(*others, before)
            home()
            val shown = all()
            drawn()
            core.config.value = Samples.config(*others, open(before)) { sos(before, 0, kind = "silent") }
            settle(20_000)
            assertEquals(emptyList(), drawn(), "it begins: ${before.state}")
            restart()
            assertEquals(shown, all(), "after a restart: ${before.state}")
            core.config.value = Samples.config(*others, before)
            settle(20_000)
            assertEquals(emptyList(), drawn(), "it is over: ${before.state}")
        }
    }

    @Test
    fun `a silent SOS that becomes loud shows at once`() = test {
        home()
        core.config.value = Samples.config(Samples.mehmet, Samples.zeynep.with(state = "sos", since = 45)) { sos(Samples.zeynep, 0, kind = "silent") }
        settle()
        core.config.value = Samples.config(Samples.mehmet, Samples.zeynep.with(state = "sos", since = 45)) { sos(Samples.zeynep, 0) }
        settle()
        says(FAMILY, "Zeynep: SOS, 14:05")
        alert.runs(SosKind.Silent)
        settle()
        assertEquals("SOS, acil durum butonu", said(SOS).single())
        alert.runs(SosKind.Sos)
        settle()
        assertEquals("SOS açık", said(SOS).single())
    }

    @Test
    fun `somebody with a silent SOS goes on being heard, but nobody reads where they go`() = test {
        home()
        core.config.value = Samples.config(Samples.mehmet, Samples.zeynep.with(state = "sos", since = 45)) { sos(Samples.zeynep, 0, kind = "silent") }
        settle(Duration.ofMinutes(50).toMillis())
        core.config.value = Samples.config(Samples.mehmet, Samples.zeynep.with(state = "sos", place = "Park", since = -50, seen = -50)) { sos(Samples.zeynep, 0, kind = "silent") }
        settle()
        says(FAMILY, "Zeynep: Haritada, az önce")
        assertTrue(said(FAMILY).none { "Park" in it })
    }

    @Test
    fun `nothing is drawn because of a silent SOS, not when it begins and not when it ends`() = test {
        home()
        drawn()
        alert.runs(SosKind.Silent, SosStage.Sending)
        settle()
        alert.runs(SosKind.Silent)
        settle()
        alert.isOver()
        settle()
        assertEquals(emptyList(), drawn())
    }

    @Test
    fun `the own SOS stands on all of them that can call for help`() = test {
        home()
        drawn()
        alert.runs(SosKind.Sos, SosStage.Sending)
        settle()
        assertEquals(setOf(FAMILY, SOS), drawn().toSet())
        assertEquals("SOS gönderiliyor", said(SOS).single())
        alert.isOver()
        settle()
        assertEquals("SOS, acil durum butonu", said(SOS).single())
    }

    @Test
    fun `a running SOS leads to the page above the lock screen, and one from another device into the app`() = test {
        home()
        assertEquals(listOf(HOLD), opens(SOS))
        alert.runs(SosKind.Sos)
        settle()
        assertEquals(listOf(HOLD), opens(SOS))
        assertEquals(HOLD, opens(FAMILY).last())
        alert.isOver()
        core.config.value = Samples.config(Samples.mehmet) { sos(Samples.ayse, 2) }
        settle()
        assertEquals(listOf("fambrella://sos/s-m-ayse?family=f-1"), opens(SOS))
        assertEquals("fambrella://sos/s-m-ayse?family=f-1", opens(FAMILY).last())
    }

    @Test
    fun `whoever is in two families lands in the one that the widget shows`() = test {
        home()
        assertEquals(
            listOf("fambrella://home?family=f-1", "fambrella://member/m-mehmet?family=f-1", "fambrella://member/m-zeynep?family=f-1", HOLD),
            opens(FAMILY),
        )
        core.signOut()
        settle()
        assertEquals("fambrella://home", opens(FAMILY).first())
        assertEquals(listOf("fambrella://home"), opens(OK))
    }

    @Test
    fun `with nobody signed in there is the emergency number, and nothing is left of the family`() = test {
        val home = home()
        core.signOut()
        settle()
        assertEquals(listOf("110 aranır. Ailene haber gitmez."), said(SOS))
        assertEquals(listOf("Giriş yap"), said(OK))
        assertTrue(said(FAMILY).none { "Mehmet" in it || "Zeynep" in it })
        home.press(null)
        assertEquals(emptyList(), core.sent)
    }

    @Test
    fun `a language that is chosen while nobody is signed in stands there when the app is closed`() = test {
        core.session.value = null
        core.config.value = null
        core.lang = "en"
        home()
        core.appVisible.value = true
        settle()
        assertEquals(listOf("Sign in"), said(OK))
        core.lang = "tr"
        core.appVisible.value = false
        settle()
        assertEquals(listOf("Giriş yap"), said(OK))
    }

    @Test
    fun `a photo takes the place of the letter, and is asked for once for each connection`() = test {
        core.config.value = Samples.config(Samples.mehmet.with(photo = "https://example.com/1"), Samples.nermin)
        home()
        settle(2_000)
        assertEquals(listOf(FAMILY, OK, SOS), drawn())
        repeat(5) {
            core.link.value = LinkState(connected = true, since = Samples.now, heardAt = core.now())
            settle(2_000)
        }
        assertEquals(1, core.faces.asked)
        core.faces.there = true
        core.link.value = LinkState(connected = true, since = core.now(), heardAt = core.now())
        settle(2_000)
        // It was on the phone already when we asked.
        assertEquals(2, core.faces.asked)
    }

    @Test
    fun `a new photo is drawn`() = test {
        core.config.value = Samples.config(Samples.mehmet.with(photo = "https://example.com/1"), Samples.nermin)
        home()
        drawn()
        core.faces.there = true
        settle(2_000)
        assertEquals(setOf(FAMILY, OK, SOS), drawn().toSet())
    }

    @Test
    fun `a home screen that refuses a picture gets the next one`() = test {
        launcher.refuses = true
        home()
        assertEquals(emptyList(), drawn())
        launcher.refuses = false
        core.link.value = LinkState(connected = true, since = Samples.now, heardAt = core.now())
        settle()
        assertEquals(listOf(FAMILY, OK, SOS), drawn())
    }

    @Test
    fun `before the first unlock nothing is drawn, and then everything`() = test {
        val user = shadowOf(context.getSystemService(UserManager::class.java))
        user.setUserUnlocked(false)
        val home = home()
        assertEquals(emptyList(), drawn())
        user.setUserUnlocked(true)
        home.draw(listOf(FAMILY))
        assertEquals(listOf(FAMILY, OK, SOS), drawn())
    }

    @Test
    fun `pictures are never larger than Android allows, however large the widget is`() = test {
        val metrics = context.resources.displayMetrics
        val whole = SizeF(metrics.widthPixels / metrics.density, metrics.heightPixels / metrics.density)
        place(FAMILY, FbFamilyWidget::class.java, whole, SizeF(whole.height, whole.width), SizeF(whole.width * 0.9f, whole.height), SizeF(whole.width, whole.height * 0.9f))
        home()
        val bytes = RemoteViews::class.java.getMethod("estimateMemoryUsage").invoke(launcher.lying.getValue(FAMILY)) as Number
        val most = 6L * metrics.widthPixels * metrics.heightPixels
        assertTrue(bytes.toLong() in most / 3..most, "$bytes of $most")
    }

    @Test
    fun `whoever signs in next does not see the press of the last person`() = test {
        val home = home()
        core.answer = CompletableDeferred(Delivery.Refused(403, "forbidden", "Bu ailede değilsin."))
        launch { home.press(null) }
        settle()
        assertEquals("Bu ailede değilsin.", said(OK).single())
        core.signOut()
        core.session.value = DeviceSession("https://api.example.com", "d-2", "token", "tr")
        core.config.value = Samples.config(Samples.can)
        settle()
        assertEquals("İyiyim", said(OK).single())
    }

    private companion object {
        const val FAMILY = 1
        const val OK = 2
        const val SOS = 3
        const val HOLD = "online.fambrella.action.SOS"
    }
}
