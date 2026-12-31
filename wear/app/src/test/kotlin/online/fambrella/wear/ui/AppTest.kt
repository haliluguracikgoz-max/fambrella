package online.fambrella.wear.ui

import android.app.Activity
import android.app.Application
import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationManager
import android.content.Intent
import android.os.Build
import android.os.Looper
import android.os.SystemClock
import android.os.VibratorManager
import android.view.KeyEvent
import android.view.MotionEvent
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.printToString
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import androidx.test.platform.app.InstrumentationRegistry
import com.google.android.wearable.compat.WearableActivityController
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import online.fambrella.watchlink.EndReason
import online.fambrella.watchlink.Reach
import online.fambrella.watchlink.SosKind
import online.fambrella.watchlink.SosPerson
import online.fambrella.watchlink.WatchLink
import online.fambrella.watchlink.helpSosId
import online.fambrella.wear.R
import online.fambrella.wear.core.Event
import online.fambrella.wear.core.NoticeKind
import online.fambrella.wear.core.Phone
import online.fambrella.wear.fake.FakeApp
import online.fambrella.wear.fake.Samples
import online.fambrella.wear.fake.Scene
import online.fambrella.wear.platform.Wakeup
import online.fambrella.wear.text.inLanguage
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.util.ReflectionHelpers

/** The app in the hand of its wearer, with the pretended phone at the other end. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [37], application = FakeApp::class, qualifiers = "w192dp-h192dp-small-notlong-round-watch-xhdpi-keyshidden-nonav")
class AppTest {
    @get:Rule
    val rule = createEmptyComposeRule()

    private val app: FakeApp get() = ApplicationProvider.getApplicationContext()

    /** The clock of the system stands still in a test. The rules of the watch get the one that [pass] moves. */
    @Before
    fun oneClock() {
        val start = System.currentTimeMillis() - SystemClock.uptimeMillis()
        app.clock = { start + SystemClock.uptimeMillis() }
    }

    private val sent: List<String> get() = app.phone.heard.map { it.first }.filter { it != WatchLink.REFRESH }

    private fun json(path: String, field: String): String? =
        app.phone.heard.lastOrNull { it.first == path }?.second
            ?.let { WatchLink.json.parseToJsonElement(it).jsonObject[field]?.jsonPrimitive?.content }

    private val shaken: Boolean
        get() = shadowOf(app.getSystemService(VibratorManager::class.java).defaultVibrator).run { isVibrating || milliseconds > 0 || pattern != null }

    /** Lets the clocks of the screen and of the app run together. */
    private fun pass(ms: Long, by: Long = 80) {
        var left = ms
        while (left > 0) {
            val step = minOf(left, by)
            // On a watch the main thread tells the screen what has changed. Here that thread is started anew for every test.
            Snapshot.sendApplyNotifications()
            // Without the second word it rounds up to whole frames, and two seconds would be over too early.
            rule.mainClock.advanceTimeBy(step, ignoreFrameDuration = true)
            shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(step))
            left -= step
        }
    }

    private fun play(scene: Scene) {
        app.play(scene, "tr")
        pass(300)
    }

    private inline fun <reified A : Activity> open(scene: Scene, test: (ActivityScenario<A>) -> Unit) {
        rule.mainClock.autoAdvance = false
        play(scene)
        ActivityScenario.launch<A>(Intent(app, A::class.java)).use {
            pass(1_000)
            app.phone.heard.clear()
            test(it)
        }
    }

    /** Turns the page until the words are in sight. What the library offers waits for a clock that stands still here. */
    private fun scrollTo(text: String) {
        val glass = rule.onRoot().fetchSemanticsNode().size.height
        repeat(20) {
            val found = rule.onAllNodesWithText(text).fetchSemanticsNodes()
            if (found.any { it.positionInRoot.y >= 0 && it.positionInRoot.y + it.size.height <= glass }) return
            rule.onAllNodes(hasScrollAction()).onFirst().performSemanticsAction(SemanticsActions.ScrollBy) { it(0f, glass / 5f) }
            pass(400)
        }
        throw AssertionError("$text is nowhere on the page: ${rule.onRoot().fetchSemanticsNode().texts()}")
    }

    @Test
    fun `one tap answers the question`() = open<MainActivity>(Scene.QUESTION) {
        rule.onNodeWithText("Nasılsın?").assertIsDisplayed()
        rule.onNode(hasText("İyiyim") and hasClickAction()).performClick()
        pass(1_000)
        assertEquals(listOf(WatchLink.ANSWER), sent)
        assertEquals("tok-ok", json(WatchLink.ANSWER, "token"))
        rule.onNodeWithText("Ailene haber verildi").assertIsDisplayed()
        pass(4_000)
        assertEquals(0, rule.onAllNodesWithText("Nasılsın?").fetchSemanticsNodes().size)
    }

    @Test
    fun `without a question the same button says it unasked`() = open<MainActivity>(Scene.FINE) {
        rule.onNode(hasText("İyiyim") and hasClickAction()).performClick()
        pass(1_000)
        assertEquals(listOf(WatchLink.OK), sent)
    }

    @Test
    fun `two seconds on the button send an SOS once`() = open<MainActivity>(Scene.FINE) {
        val button = rule.onNode(hasText("2\u00A0saniye basılı\u00A0tut", substring = true))
        button.performTouchInput { down(center) }
        pass(1_500)
        assertTrue(sent.isEmpty())
        pass(1_000)
        assertEquals(listOf(WatchLink.SOS_START), sent)
        assertEquals("sos", json(WatchLink.SOS_START, "kind"))
        rule.onRoot().performTouchInput { up() }
        pass(12_000)
        assertEquals(listOf(WatchLink.SOS_START), sent)
        rule.onNodeWithText("SOS ailene gönderildi").assertIsDisplayed()
        scrollTo("Mehmet")
        rule.onNodeWithText("Geliyor").assertExists()
    }

    @Test
    fun `a person opens on the phone in the family that the watch shows`() = open<MainActivity>(Scene.FINE) {
        scrollTo("Mehmet")
        rule.onNodeWithText("Mehmet").performClick()
        pass(1_000)
        scrollTo("Telefonda aç")
        rule.onNodeWithText("Telefonda aç").performClick()
        pass(500)
        assertEquals("fambrella://member/m-mehmet?family=f-1", json(WatchLink.OPEN, "link"))
    }

    @Test
    fun `on a watch without a lock an SOS ends on the phone`() = open<MainActivity>(Scene.FINE) {
        startSos()
        scrollTo("Telefondan bitir")
        assertEquals(0, rule.onAllNodesWithText("Güvendeyim").fetchSemanticsNodes().size)
        rule.onNodeWithText("Telefondan bitir").performClick()
        pass(500)
        assertEquals(listOf(WatchLink.SOS_START, WatchLink.OPEN), sent)
        assertEquals("fambrella://sos/" + json(WatchLink.SOS_START, "id"), json(WatchLink.OPEN, "link"))
        assertNotNull(app.core.state.value.emergency)
    }

    @Test
    fun `on a watch with a lock it ends after one question`() {
        shadowOf(app.getSystemService(KeyguardManager::class.java)).setIsDeviceSecure(true)
        open<MainActivity>(Scene.FINE) {
            startSos()
            scrollTo("Güvendeyim")
            rule.onNodeWithText("Güvendeyim").performClick()
            pass(1_000)
            rule.onNodeWithText("SOS bitsin mi?").assertIsDisplayed()
            assertEquals(listOf(WatchLink.SOS_START), sent)
            rule.onNodeWithText("Güvendeyim").performClick()
            pass(1_000)
            assertEquals(listOf(WatchLink.SOS_START, WatchLink.SOS_END), sent)
            assertEquals("safe", json(WatchLink.SOS_END, "reason"))
            pass(4_000)
            rule.onNode(hasText("İyiyim") and hasClickAction()).assertIsDisplayed()
        }
    }

    /** And waits until the family knows. */
    private fun startSos() {
        scrollTo("2\u00A0saniye basılı\u00A0tut")
        rule.onNode(hasText("2\u00A0saniye basılı\u00A0tut", substring = true)).performSemanticsAction(SemanticsActions.OnLongClick)
        pass(9_000)
    }

    @Test
    fun `a Yardım lazım that the phone refuses becomes an SOS before the eyes of the wearer`() = open<MainActivity>(Scene.QUESTION) {
        app.phone.refuse()
        scrollTo("Yardım lazım")
        rule.onNodeWithText("Yardım lazım").performClick()
        pass(2_000)
        assertEquals(listOf(WatchLink.ANSWER, WatchLink.SOS_START), sent)
        rule.onNodeWithText("SOS henüz gitmedi").assertIsDisplayed()
        assertEquals(helpSosId("tok-help"), app.core.state.value.emergency?.id)
    }

    @Test
    fun `letting go early sends nothing and says so`() = open<MainActivity>(Scene.FINE) {
        rule.onNode(hasText("2\u00A0saniye basılı\u00A0tut", substring = true)).performTouchInput { down(center) }
        pass(1_500)
        rule.onRoot().performTouchInput { up() }
        pass(300)
        rule.onNodeWithText("SOS gitmedi.", substring = true).assertIsDisplayed()
        pass(5_000)
        assertTrue(sent.isEmpty())
        assertNull(app.core.state.value.emergency)
    }

    @Test
    fun `a screen reader sends it as an action of its own`() = open<MainActivity>(Scene.FINE) {
        rule.onNode(hasText("2\u00A0saniye basılı\u00A0tut", substring = true)).performSemanticsAction(SemanticsActions.OnLongClick)
        pass(500)
        assertEquals(listOf(WatchLink.SOS_START), sent)
    }

    @Test
    fun `two fingers for two seconds send a silent SOS that nobody can notice`() = open<MainActivity>(Scene.FINE) {
        val before = rule.onRoot().fetchSemanticsNode().texts()
        rule.onRoot().performTouchInput {
            down(0, center - Offset(40f, 0f))
            down(1, center + Offset(40f, 10f))
        }
        pass(1_800)
        assertTrue(sent.isEmpty())
        pass(400)
        assertEquals(listOf(WatchLink.SOS_START), sent)
        assertEquals("silent", json(WatchLink.SOS_START, "kind"))
        rule.onRoot().performTouchInput { up(0); up(1) }
        for (moment in 1..20) {
            pass(500)
            assertEquals(before, rule.onRoot().fetchSemanticsNode().texts())
        }
        assertFalse(shaken)
        assertNull(shadowOf(app as Application).nextStartedService)
        assertNotNull(app.core.state.value.emergency)
    }

    @Test
    fun `an SOS without a phone waits, says so, and leaves as soon as the phone is back`() = open<MainActivity>(Scene.AWAY) {
        scrollTo("SOS")
        rule.onNode(hasText("2\u00A0saniye basılı\u00A0tut", substring = true)).performSemanticsAction(SemanticsActions.OnLongClick)
        pass(1_000)
        rule.onNodeWithText("SOS henüz gitmedi").assertIsDisplayed()
        assertTrue(sent.isEmpty())
        play(Scene.FINE)
        pass(1_000)
        assertEquals(Phone.CONNECTED, app.core.state.value.phone)
        assertEquals(WatchLink.SOS_START, sent.first())
        pass(4_000)
        rule.onNodeWithText("SOS ailene gönderildi").assertIsDisplayed()
    }

    @Test
    fun `while an SOS runs it stays on the sleeping screen, and afterwards the app does not`() = open<MainActivity>(Scene.FINE) {
        val clock = SemanticsMatcher("shows the time") { node -> node.texts().singleOrNull()?.matches("\\d{1,2}:\\d{2}".toRegex()) == true }
        assertNull(WearableActivityController.awake)
        startSos()
        WearableActivityController.sleep()
        pass(500)
        rule.onNode(clock).assertIsDisplayed()
        rule.onAllNodesWithText("SOS ailene gönderildi").onLast().assertIsDisplayed()
        WearableActivityController.wake()
        pass(500)
        rule.onNode(clock).assertDoesNotExist()
        app.core.on(Event.EndSos(EndReason.SAFE))
        pass(4_000)
        assertNull(WearableActivityController.awake)
    }

    @Test
    fun `the siren is answered and the alert closes`() = open<AlertActivity>(Scene.SIREN) { alert ->
        rule.onNodeWithText("Mehmet sana sesleniyor").assertIsDisplayed()
        assertTrue(shaken)
        rule.onNodeWithText("Buradayım").performClick()
        pass(1_000)
        assertEquals(listOf(WatchLink.SIREN_ANSWER), sent)
        pass(9_000)
        alert.onActivity { assertTrue(it.isFinishing) }
    }

    @Test
    fun `the safety timer offers more time and still takes an answer when it has run out`() = open<AlertActivity>(Scene.TIMER) {
        rule.onNodeWithText("İyiyim").assertIsDisplayed()
        rule.onNodeWithText("15 dakika daha").assertIsDisplayed()
        pass(2_000)
        val time = rule.onAllNodesWithText("1:5", substring = true).fetchSemanticsNodes().singleOrNull()
        assertTrue(
            "${app.core.state.value} ${app.clock()} ${rule.onRoot().printToString(100)}",
            time != null && time.layoutInfo.isPlaced && time.boundsInRoot.height > 0 && time.boundsInRoot.top >= 0,
        )
        pass(120_000, by = 1_000)
        rule.onNodeWithText("Süre doldu").assertIsDisplayed()
        assertNull(app.core.state.value.ringing(app.clock()))
        rule.onNodeWithText("15 dakika daha").performClick()
        pass(1_000)
        assertEquals("tok-more", json(WatchLink.ANSWER, "token"))
        rule.onNodeWithText("Yeni bitiş saati 22:45.", substring = true).assertIsDisplayed()
    }

    @Test
    fun `the way to help is in sight before a long explanation`() = open<AlertActivity>(Scene.UNANSWERED) {
        rule.onNodeWithText("Ara").assertIsDisplayed()
        val glass = rule.onRoot().fetchSemanticsNode().size.height
        val call = rule.onNodeWithText("Ara").fetchSemanticsNode()
        assertTrue("all of it", call.positionInRoot.y + call.size.height <= glass * 0.95f)
        // What lies out of sight has no place yet.
        val why = rule.onNodeWithText("20 dakikadır yanıt yok", substring = true).fetchSemanticsNode()
        assertTrue(
            "${call.boundsInRoot} ${why.boundsInRoot} ${rule.onRoot().printToString(100)}",
            !why.layoutInfo.isPlaced || why.boundsInRoot.isEmpty || why.positionInRoot.y > call.positionInRoot.y,
        )
    }

    @Test
    fun `the server's own answers work from the notification`() {
        play(Scene.TIMER)
        assertEquals(listOf("İyiyim", "15 dakika daha"), notices.single().actions.map { it.title.toString() })
        notices.single().actions.last().actionIntent.send()
        pass(1_000)
        assertEquals("tok-more", json(WatchLink.ANSWER, "token"))
        assertEquals(0, notices.size)
    }

    @Test
    fun `nobody is told to call when the SOS is silent`() = open<AlertActivity>(Scene.SILENT_SOS) {
        rule.onNodeWithText("Arama, mesaj\u00A0atma").assertIsDisplayed()
        assertEquals(0, rule.onAllNodesWithText("Telefondan ara").fetchSemanticsNodes().size)
    }

    // ---- a tap on the tile ----

    /** Opens the app the way the tile does, and does not wait for what comes of it. */
    private fun tap(
        scene: Scene, tap: Tap = Tap.OK, intent: Intent = Tap.intent(app, tap), before: () -> Unit = {}, test: (ActivityScenario<MainActivity>) -> Unit,
    ) {
        rule.mainClock.autoAdvance = false
        play(scene)
        before()
        app.phone.heard.clear()
        ActivityScenario.launch<MainActivity>(intent).use {
            pass(240)
            test(it)
        }
    }

    private fun ActivityScenario<MainActivity>.closed(): Boolean {
        var closed = false
        onActivity { closed = it.isFinishing }
        return closed
    }

    @Test
    fun `İyiyim on the tile is sent once, says what became of it, and the page goes again`() = tap(Scene.FINE) { page ->
        assertEquals(listOf(WatchLink.OK), sent)
        assertNotNull(json(WatchLink.OK, "touchedAt"))
        rule.onNodeWithText("Gönderiliyor").assertIsDisplayed()
        assertFalse(page.closed())
        pass(800)
        rule.onNodeWithText("Ailene haber verildi").assertIsDisplayed()
        assertFalse(page.closed())
        pass(3_500)
        assertTrue(page.closed())
        assertEquals(listOf(WatchLink.OK), sent)
    }

    @Test
    fun `it answers the question when there is one`() = tap(Scene.QUESTION) { page ->
        assertEquals(listOf(WatchLink.ANSWER), sent)
        assertEquals("tok-ok", json(WatchLink.ANSWER, "token"))
        assertNotNull(json(WatchLink.ANSWER, "touchedAt"))
        pass(5_000)
        assertTrue(page.closed())
    }

    @Test
    fun `what did not get through is said as plainly, and is not tried again`() = tap(Scene.AWAY) { page ->
        pass(500)
        // The page beneath says it too.
        rule.onAllNodesWithText("Telefonun bağlı değil", substring = true).onLast().assertIsDisplayed()
        assertEquals(NoticeKind.NO_PHONE, app.core.state.value.notice?.kind)
        assertEquals(0, rule.onAllNodesWithText("Ailene haber verildi").fetchSemanticsNodes().size)
        pass(9_000)
        assertTrue(page.closed())
        play(Scene.FINE)
        pass(5_000)
        assertEquals(emptyList<String>(), sent)
    }

    @Test
    fun `what still waits on the phone is not called done`() = tap(Scene.OFFLINE) { page ->
        pass(1_000)
        rule.onNodeWithText("Telefonunun interneti yok.\nBağlanınca gönderilecek.").assertIsDisplayed()
        assertEquals(0, rule.onAllNodesWithText("Ailene haber verildi").fetchSemanticsNodes().size)
        pass(9_000)
        assertTrue(page.closed())
    }

    @Test
    fun `one tap is one İyiyim, also when Android builds the page again`() = tap(Scene.FINE) { page ->
        page.recreate()
        pass(5_000)
        assertEquals(listOf(WatchLink.OK), sent)
        rule.onNode(hasText("İyiyim") and hasClickAction()).assertIsDisplayed()
    }

    @Test
    fun `nothing is sent when the page comes back with the recent apps`() {
        val again = Tap.intent(app, Tap.OK).addFlags(Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY)
        tap(Scene.FINE, intent = again) { page ->
            pass(5_000)
            assertEquals(emptyList<String>(), sent)
            assertFalse(page.closed())
        }
    }

    @Test
    fun `no other app can say it for the wearer`() {
        val foreign = Intent(app, MainActivity::class.java).putExtra(Tap.WHAT, Tap.OK.name)
        for (intent in listOf(foreign, Intent(foreign).putExtra(Tap.KEY, ""), Intent(foreign).putExtra(Tap.KEY, "a guess"))) {
            tap(Scene.FINE, intent = intent) { page ->
                pass(1_000)
                assertEquals(emptyList<String>(), sent)
                assertFalse(page.closed())
            }
        }
    }

    @Test
    fun `a new tap on the tile counts anew, also while the app is open`() = open<MainActivity>(Scene.FINE) { page ->
        page.onActivity { InstrumentationRegistry.getInstrumentation().callActivityOnNewIntent(it, Tap.intent(app, Tap.OK)) }
        pass(240)
        assertEquals(listOf(WatchLink.OK), sent)
        rule.onNodeWithText("Gönderiliyor").assertIsDisplayed()
        pass(5_000)
        assertTrue(page.closed())
    }

    @Test
    fun `during one's own SOS the tile's button leads to it and tells nobody that all is well`() =
        tap(Scene.FINE, before = { app.core.on(Event.StartSos(SosKind.SOS)); pass(9_000) }) { page ->
            pass(1_000)
            assertEquals(emptyList<String>(), sent)
            rule.onNodeWithText("SOS ailene gönderildi").assertIsDisplayed()
            pass(9_000)
            assertFalse(page.closed())
        }

    @Test
    fun `no alert comes between a tap on the tile and its answer`() = tap(Scene.SIREN) {
        pass(500)
        assertEquals(emptyList<String>(), opened())
        assertEquals(listOf(WatchLink.OK), sent)
    }

    @Test
    fun `Telefonda aç on the tile opens the page that helps`() {
        for ((scene, link) in listOf(Scene.SIGNED_OUT to "fambrella://home", Scene.OFF to "fambrella://licence")) {
            tap(scene, Tap.OPEN) { page ->
                assertEquals(listOf(WatchLink.OPEN), sent)
                assertEquals(link, json(WatchLink.OPEN, "link"))
                assertNotNull(json(WatchLink.OPEN, "touchedAt"))
                pass(5_000)
                assertTrue(page.closed())
            }
        }
    }

    // ---- off ----

    @Test
    fun `off, a tile from before sends nothing, and the page says why`() = tap(Scene.OFF) { page ->
        pass(5_000)
        assertEquals(emptyList<String>(), sent)
        assertFalse(page.closed())
        rule.onNodeWithText("Fambrella kapalı").assertIsDisplayed()
    }

    @Test
    fun `off, the SOS is still one hold away, and nobody can say that all is well`() = open<MainActivity>(Scene.OFF) {
        assertEquals(0, rule.onAllNodesWithText("İyiyim").fetchSemanticsNodes().size)
        rule.onNode(hasText("2 saniye basılı tut", substring = true)).assertIsDisplayed()
        scrollTo("Telefonda aç")
        rule.onNodeWithText("Telefonda aç").performClick()
        pass(4_000)
        assertEquals("fambrella://licence", json(WatchLink.OPEN, "link"))
        startSos()
        assertEquals(listOf(WatchLink.OPEN, WatchLink.SOS_START), sent)
        rule.onNodeWithText("SOS ailene gönderildi").assertIsDisplayed()
    }

    private fun dialled(): List<String> =
        generateSequence { shadowOf(app as Application).nextStartedActivity }.filter { it.action == Intent.ACTION_DIAL }.map { "${it.data}" }.toList()

    @Test
    fun `where an SOS reaches nobody the number stands in its place`() = open<MainActivity>(Scene.CLOSED) {
        assertEquals(0, rule.onAllNodesWithText("SOS").fetchSemanticsNodes().size)
        dialled()
        rule.onNodeWithText("Acil çağrı 112").assertIsDisplayed().performClick()
        pass(300)
        assertEquals(listOf("tel:112"), dialled())
        scrollTo(noSos)
        assertEquals(emptyList<String>(), sent)
        // Somebody can be reached again: the button is in its place, and the page begins at the top.
        play(Scene.OFF)
        pass(1_000)
        rule.onNodeWithText("Fambrella kapalı").assertIsDisplayed()
        rule.onNode(hasText("2\u00A0saniye basılı\u00A0tut", substring = true)).assertIsDisplayed()
    }

    private val noSos = "SOS çalışmaz.\nAcil durumda 112 numarasını ara"

    @Test
    fun `the tile calls that number, and the way to the SOS leads to it as well`() {
        tap(Scene.CLOSED, Tap.CALL) { assertEquals(listOf("tel:112"), dialled()) }
        tap(Scene.CLOSED, intent = MainActivity.sos(app)) {
            pass(1_000)
            rule.onNodeWithText("Acil çağrı 112").assertIsDisplayed()
            scrollTo(noSos)
            assertEquals(emptyList<String>(), sent)
        }
    }

    @Test
    fun `there two fingers send nothing and pretend nothing`() = open<MainActivity>(Scene.CLOSED) {
        rule.onRoot().performTouchInput {
            down(0, center - Offset(40f, 0f))
            down(1, center + Offset(40f, 10f))
        }
        pass(2_300)
        rule.onRoot().performTouchInput { up(0); up(1) }
        // The page beneath may show it too.
        rule.onAllNodesWithText(noSos).onLast().assertIsDisplayed()
        assertEquals(NoticeKind.NO_SOS, app.core.state.value.notice?.kind)
        assertEquals(emptyList<String>(), sent)
        assertFalse("nobody next to the wearer hears of it", shaken)
        assertNull(app.core.state.value.emergency)
    }

    @Test
    fun `a page about somebody who is gone leads home`() = open<MainActivity>(Scene.FINE) {
        scrollTo("Mehmet")
        rule.onNodeWithText("Mehmet").performClick()
        pass(1_000)
        rule.onNodeWithText("Nasılsın?").assertIsDisplayed()
        play(Scene.OFF)
        pass(1_500)
        rule.onNodeWithText("Fambrella kapalı").assertIsDisplayed()
    }

    // ---- tile and watch face ----

    /** How often the watch face was asked to show something new. The tile is asked in the same moment. */
    private val drawnAnew: Int get() = shadowOf(app as Application).broadcastIntents.count { "COMPLICATION" in it.action.orEmpty().uppercase() || "UPDATE" in it.action.orEmpty() }

    @Test
    fun `nothing on the wrist is drawn anew because somebody calls in secret`() = open<MainActivity>(Scene.FINE) {
        val before = drawnAnew
        assertTrue("$before", before > 0)
        // The wearer, from the first second to the last.
        app.core.on(Event.StartSos(SosKind.SILENT))
        pass(15_000)
        assertEquals("silent", app.core.state.value.summary?.mySos?.kind?.name?.lowercase())
        assertEquals(before, drawnAnew)
        pass(60_000, by = 1_000)
        app.core.on(Event.SummaryArrived(app.core.state.value.summary!!.copy(mySos = null)))
        assertFalse(app.core.state.value.silentRunning)
        assertEquals(before, drawnAnew)
        // Somebody else.
        play(Scene.SILENT_SOS)
        assertEquals(1, app.core.state.value.alerts.size)
        assertEquals(before, drawnAnew)
        play(Scene.OFF)
        assertTrue("but for this it is", drawnAnew > before)
    }

    // ---- alerts ----

    /** The pages the app has opened since this was last asked. */
    private fun opened(): List<String> =
        generateSequence { shadowOf(app as Application).nextStartedActivity }.map { it.component!!.className.substringAfterLast('.') }.toList()

    /** The alerts in the system's list. */
    private val notices: List<Notification>
        get() = app.getSystemService(NotificationManager::class.java).activeNotifications.filter { it.tag != null }.map { it.notification }

    private fun ring() {
        app.core.on(Event.AlertArrived(Samples("tr", app.clock(), turn = "${app.clock()}").siren()))
        pass(300)
    }

    private fun ActivityScenario<MainActivity>.finger(action: Int) = onActivity {
        val now = SystemClock.uptimeMillis()
        it.dispatchTouchEvent(MotionEvent.obtain(now, now, action, 20f, 20f, 0))
    }

    @Test
    fun `an alert takes the open app, but not from under a finger, and not before the wearer's own SOS`() = open<MainActivity>(Scene.FINE) { home ->
        assertEquals(emptyList<String>(), opened())
        home.finger(MotionEvent.ACTION_DOWN)
        ring()
        assertEquals(emptyList<String>(), opened())
        assertEquals("it is in the list", 1, notices.size)
        home.finger(MotionEvent.ACTION_UP)
        ring()
        assertEquals(listOf("AlertActivity"), opened())
        startSos()
        ring()
        assertEquals(emptyList<String>(), opened())
        assertEquals(3, notices.size)
    }

    @Test
    fun `whoever opens the app finds the alert that waits, but only once`() = open<MainActivity>(Scene.SIREN) { home ->
        assertEquals(listOf("AlertActivity"), opened())
        app.lookedAt(app.core.state.value.alerts.single())
        home.moveToState(Lifecycle.State.STARTED).moveToState(Lifecycle.State.RESUMED)
        pass(300)
        assertEquals(emptyList<String>(), opened())
    }

    @Test
    fun `whoever comes to call for help is not held up by an alert`() {
        rule.mainClock.autoAdvance = false
        play(Scene.SIREN)
        ActivityScenario.launch<MainActivity>(MainActivity.sos(app)).use {
            pass(1_000)
            assertEquals(emptyList<String>(), opened())
            rule.onNode(hasText("2\u00A0saniye basılı\u00A0tut", substring = true)).assertExists()
        }
    }

    @Test
    fun `an open alert can be found again on the first page`() = open<MainActivity>(Scene.HELP) {
        opened()
        rule.onNodeWithText("Nermin yardım istiyor").performClick()
        pass(300)
        assertEquals(listOf("AlertActivity"), opened())
    }

    @Test
    fun `the alert that was tapped is the one on the page, and the next one follows`() {
        rule.mainClock.autoAdvance = false
        play(Scene.SIREN)
        val siren = app.core.state.value.alerts.single().key
        play(Scene.SOS)
        assertEquals("Ayşe yardım istiyor", app.core.state.value.alerts.first().title)
        ActivityScenario.launch<AlertActivity>(AlertActivity.intent(app, siren)).use {
            pass(1_000)
            rule.onNodeWithText("Mehmet sana sesleniyor").assertIsDisplayed()
            rule.onNodeWithText("Buradayım").performClick()
            pass(8_000)
            rule.onNodeWithText("Ayşe yardım istiyor").assertIsDisplayed()
        }
    }

    @Test
    fun `a tap that was meant for the page before answers nothing`() {
        rule.mainClock.autoAdvance = false
        play(Scene.SIREN)
        ActivityScenario.launch(AlertActivity::class.java).use {
            pass(240)
            rule.onNodeWithText("Buradayım").performClick()
            pass(1_000)
            assertEquals(emptyList<String>(), sent)
            rule.onNodeWithText("Buradayım").performClick()
            pass(200)
            assertEquals(listOf(WatchLink.SIREN_ANSWER), sent)
        }
    }

    @Test
    fun `two fingers also work on an alert, and it goes without a word`() = open<AlertActivity>(Scene.SIREN) { alert ->
        rule.onRoot().performTouchInput {
            down(0, center - Offset(40f, 0f))
            down(1, center + Offset(40f, 10f))
        }
        pass(2_300)
        assertEquals(listOf(WatchLink.SOS_START), sent)
        assertEquals("silent", json(WatchLink.SOS_START, "kind"))
        alert.onActivity { assertTrue(it.isFinishing) }
        assertEquals(emptyList<Notification>(), notices)
    }

    @Test
    fun `a side button that is held sends a silent SOS once`() = open<MainActivity>(Scene.FINE) { home ->
        fun hold(ms: Long) = home.onActivity {
            it.dispatchKeyEvent(KeyEvent(0, ms, KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_STEM_1, (ms / 50).toInt()))
        }
        hold(0)
        hold(1_950)
        assertEquals(emptyList<String>(), sent)
        hold(2_000)
        hold(2_050)
        pass(300)
        assertEquals(listOf(WatchLink.SOS_START), sent)
        assertEquals("silent", json(WatchLink.SOS_START, "kind"))
    }

    @Test
    fun `an answer from the notification that does not get through comes back to it`() {
        play(Scene.SIREN)
        app.phone.refuse()
        notices.single().actions.single().actionIntent.send()
        pass(1_000)
        assertEquals(listOf(WatchLink.SIREN_ANSWER), sent)
        val failed = app.inLanguage("tr").getString(R.string.tile_failed)
        assertEquals(failed, notices.single().extras.getCharSequence(Notification.EXTRA_TEXT).toString())
    }

    /** The last Android on which an app may light the glass of a sleeping watch. */
    private fun onAndroid13(test: () -> Unit) {
        val real = Build.VERSION.SDK_INT
        ReflectionHelpers.setStaticField(Build.VERSION::class.java, "SDK_INT", 33)
        try {
            test()
        } finally {
            ReflectionHelpers.setStaticField(Build.VERSION::class.java, "SDK_INT", real)
        }
    }

    private val importance: Int
        get() = app.getSystemService(NotificationManager::class.java).getNotificationChannel(notices.single().channelId).importance

    @Test
    fun `an older watch lights up for an SOS`() = onAndroid13 {
        play(Scene.SILENT_SOS)
        assertTrue(app.light.isHeld)
        assertTrue(shaken)
        assertEquals(NotificationManager.IMPORTANCE_HIGH, importance)
    }

    @Test
    fun `it stays dark and still when the danger may stand next to the wearer`() = onAndroid13 {
        play(Scene.SILENT_NEAR)
        assertFalse(app.light.isHeld)
        assertFalse(shaken)
        assertEquals(NotificationManager.IMPORTANCE_LOW, importance)
        assertEquals(emptyList<String>(), opened())
    }

    @Test
    fun `swiping the notification away calms the wrist and answers nothing`() {
        play(Scene.SIREN)
        assertTrue(shaken)
        notices.single().deleteIntent.send()
        pass(300)
        assertTrue(shadowOf(app.getSystemService(VibratorManager::class.java).defaultVibrator).isCancelled)
        assertEquals(emptyList<String>(), sent)
        assertEquals(1, app.core.state.value.alerts.size)
    }

    @Test
    fun `after a restart of the watch the open alerts are in the list again`() {
        play(Scene.SIREN)
        app.getSystemService(NotificationManager::class.java).cancelAll()
        app.sendBroadcast(Intent(Intent.ACTION_BOOT_COMPLETED).setClass(app, Wakeup::class.java))
        pass(300)
        assertEquals(1, notices.size)
    }

    @Test
    fun `two people of the same name can both be told by text message`() = open<MainActivity>(Scene.FINE) {
        startSos()
        val summary = app.core.state.value.summary!!
        val can = SosPerson(name = "Can", state = Reach.SMS)
        app.core.on(Event.SummaryArrived(summary.copy(mySos = summary.mySos!!.copy(people = listOf(can, can)))))
        pass(500)
        scrollTo("Telefondan bitir")
        assertEquals(2, rule.onAllNodesWithText("Can").fetchSemanticsNodes().size)
    }

    private fun androidx.compose.ui.semantics.SemanticsNode.texts(): List<String> =
        config.getOrElseNullable(androidx.compose.ui.semantics.SemanticsProperties.Text) { null }.orEmpty().map { it.text } +
            children.flatMap { it.texts() }
}
