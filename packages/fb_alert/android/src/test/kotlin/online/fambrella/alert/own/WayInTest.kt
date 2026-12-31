package online.fambrella.alert.own

import android.app.Activity
import android.app.Application
import android.app.KeyguardManager
import android.content.ComponentName
import android.app.Notification
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.ShortcutManager
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.os.Vibrator
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import java.time.Duration
import kotlin.concurrent.thread
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.runBlocking
import online.fambrella.alert.AlertPart
import online.fambrella.alert.card.AlertActivity
import online.fambrella.alert.card.NeutralActivity
import online.fambrella.alert.own.OwnWay.State
import online.fambrella.alert.ui.SosRing
import online.fambrella.core.DeviceConfig
import online.fambrella.core.Envelope
import online.fambrella.core.FbPerson
import online.fambrella.core.SosEnd
import online.fambrella.core.SosKind
import online.fambrella.core.parseJsonObject
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ActivityController

/**
 * The whole part with the core behind it: somebody else calls, and the person needs help themselves in that moment. No
 * way to the own SOS may end on the card of the other one. One story, because the part lives as long as the process.
 */
@RunWith(RobolectricTestRunner::class)
class WayInTest {
    /** Any screen of the app. */
    class App : Activity()

    private val phone: Application = RuntimeEnvironment.getApplication()
    private val shade = phone.getSystemService(NotificationManager::class.java)
    private val vibrator = shadowOf(phone.getSystemService(Vibrator::class.java)).apply { setHasVibrator(true) }
    private val part = AlertPart.get(phone)
    private var number = 0

    private val calls = listOf(
        """"type":"siren.start","data":{"sirenId":"%s","ringSec":60}""",
        """"type":"sos.start","data":{"sosId":"%s","kind":"sos"}""",
        """"type":"timer.alert","data":{"timerId":"%s"}""",
    )

    /** Lets the time of the phone go as fast as ours, because half of the part lives in threads of its own. */
    private fun pass(ms: Long, until: () -> Boolean = { false }): Boolean {
        val end = System.nanoTime() + ms * 1_000_000
        while (System.nanoTime() < end) {
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(20))
            if (until()) return true
            Thread.sleep(20)
        }
        return until()
    }

    /** Somebody else calls. Returns the tag of the notification. [loudest]: nothing more urgent sounds. */
    private fun call(what: String, loudest: Boolean = true): String {
        val id = "e${number++}"
        val envelope = Envelope.parse(
            """{"v":1,"id":"$id","priority":"critical","memberId":"m-$id","notify":{"channel":"sos","sound":"${if (loudest) "urgent" else "none"}","title":"Başlık","body":"Metin","tag":"$id"},${what.format(id)}}""",
        )!!
        thread(isDaemon = true) { runBlocking { part.alerts.arrived(envelope) } }
        assertTrue(pass(10_000) { note(id) != null && (!loudest || part.alerts.board.value.sounding?.tag == id) }, "the alert $id is there")
        return id
    }

    private fun note(tag: String): Notification? = shade.activeNotifications.firstOrNull { it.tag == tag }?.notification

    /** Without a sound and without a word: it does not even come down from above. */
    private fun lies(tag: String) = note(tag).let { it != null && it.fullScreenIntent == null && it.flags and Notification.FLAG_ONLY_ALERT_ONCE != 0 }

    private fun falls(tag: String) = note(tag).let { it != null && it.fullScreenIntent == null && it.flags and Notification.FLAG_ONLY_ALERT_ONCE == 0 }

    private fun fills(tag: String) = note(tag)?.fullScreenIntent?.let { shadowOf(it).savedIntent.component?.className } == AlertActivity::class.java.name

    /** Whether we have opened the card ourselves since the last look. */
    private fun cardOpened(): Boolean = generateSequence { shadowOf(phone).nextStartedActivity }.toList()
        .any { it.component?.className == AlertActivity::class.java.name }

    private fun views(view: View): Sequence<View> =
        sequenceOf(view) + if (view is ViewGroup) (0 until view.childCount).asSequence().flatMap { views(view.getChildAt(it)) } else emptySequence()

    private fun ring(card: Activity): View? = views(card.window.decorView).firstOrNull { it is SosRing }

    private fun <A : Activity> ActivityController<A>.finished() {
        get().finish()
        pause().stop().destroy()
    }

    private fun over() {
        part.alerts.board.value.alerts.forEach { part.alerts.over(it.key) }
        pass(300)
        cardOpened()
    }

    /** What each way in opens. The big widget and the small one share theirs, and so do the shortcut and the tile. */
    private fun ways(): Map<String, Intent> {
        val shortcut = assertNotNull(phone.getSystemService(ShortcutManager::class.java).dynamicShortcuts.firstOrNull { it.id == "sos" }?.intent)
        return mapOf(
            "widget" to Intent("online.fambrella.action.SOS").setPackage(phone.packageName),
            "shortcut" to shortcut,
            "tile and notification" to shadowOf(SosActivity.pending(phone)).savedIntent,
            "button of the notification" to shadowOf(SosActivity.pending(phone, emergency = true)).savedIntent,
        )
    }

    @Test fun `whatever sounds and whatever arrives, the way to the own SOS is free`() {
        val app = Robolectric.buildActivity(App::class.java).setup()
        assertTrue(pass(5000) { phone.getSystemService(ShortcutManager::class.java).dynamicShortcuts.isNotEmpty() })
        app.pause().stop()
        pass(1500)
        cardOpened()

        // Android may open the card in the very moment in which the person goes to the page. Then it goes at once.
        val going = Robolectric.buildActivity(SosActivity::class.java, SosActivity.intent(phone)).create()
        assertEquals(State.InFront, part.way.now)
        val byItself = Robolectric.buildActivity(AlertActivity::class.java, shadowOf(AlertActivity.pending(phone)).savedIntent).create()
        assertTrue(byItself.get().isFinishing)
        byItself.destroy()
        // Whoever touches the notification of the other one gets the card.
        assertNotNull(shadowOf(AlertActivity.pending(phone, "sos:s")).savedIntent.data)
        going.destroy()
        assertEquals(State.Free, part.way.now)

        for ((name, way) in ways()) {
            assertEquals(SosActivity::class.java.name, phone.packageManager.resolveActivity(way, 0)?.activityInfo?.name, name)
            for (what in calls) {
                val first = call(what)
                assertTrue(pass(3000) { fills(first) }, "$name, $what: with nothing else on the screen the card opens")
                assertTrue(pass(3000) { vibrator.isVibrating })
                cardOpened()

                val page = Robolectric.buildActivity(SosActivity::class.java, way).setup()
                assertTrue(pass(3000) { lies(first) }, "$name, $what: it makes room for the page")
                assertTrue(pass(2000) { !vibrator.isVibrating }, "… and does not shake the button")
                // Once longer than the phone looks whether somebody has seen the alert.
                pass(if (number == 1) 5500 else 300)
                val second = call(calls[(calls.indexOf(what) + 1) % calls.size], loudest = false)
                pass(800)
                assertFalse(cardOpened(), "$name, $what: no card opens above the page")
                assertTrue(lies(first) && lies(second), "$name, $what: both lie in the notifications")
                assertFalse(page.get().isFinishing)

                page.finished()
                val loudest = part.alerts.board.value.sounding!!.tag
                assertTrue(pass(3000) { fills(loudest) || cardOpened() }, "$name, $what: the page is left, and the call is back")
                assertTrue(pass(3000) { vibrator.isVibrating })
                over()
            }
        }

        // The own SOS runs, started on the wrist, and nobody looks at the phone.
        val own = part.startSos()
        assertTrue(pass(3000) { part.way.now == State.Taken })
        for (what in calls) {
            val tag = call(what)
            pass(800)
            assertTrue(falls(tag), "$what: it comes down from above, but no card opens")
            assertFalse(cardOpened())
            assertFalse(vibrator.isVibrating)
            over()
        }
        val late = call(calls[1])
        part.endSos(own, SosEnd.Safe)
        assertTrue(pass(5000) { fills(late) || cardOpened() }, "the own SOS is over, and the other one is back")
        over()

        // Whoever opens the app while it rings sees why, but only once: then the tab with the button can be reached.
        call(calls[0])
        cardOpened()
        app.restart().resume()
        assertTrue(pass(3000, ::cardOpened), "nobody has seen the card yet")
        app.pause().stop()
        val card = Robolectric.buildActivity(AlertActivity::class.java).setup()
        pass(500)
        card.finished()
        pass(500)
        cardOpened()
        app.restart().resume()
        pass(1500)
        assertFalse(cardOpened(), "the person has left the card")
        app.pause().stop()
        over()

        // Above the lock screen there may be nothing but the card of the other one. The way stands in its corner.
        for (what in calls.filter { "sos.start" in it || "siren.start" in it }.also { assertEquals(2, it.size) }) {
            val tag = call(what)
            val open = Robolectric.buildActivity(AlertActivity::class.java).setup()
            assertTrue(pass(3000) { ring(open.get()) != null }, "$what: the way to the own SOS")
            cardOpened()
            val before = part.driver.current.value?.id
            assertTrue(ring(open.get())!!.performClick())
            assertEquals(SosActivity::class.java.name, shadowOf(phone).nextStartedActivity?.component?.className)
            assertEquals(before, part.driver.current.value?.id, "$what: it only opens the page")
            open.pause()
            val page = Robolectric.buildActivity(SosActivity::class.java, SosActivity.intent(phone)).setup()
            open.stop()
            assertTrue(pass(3000) { lies(tag) }, "$what: it makes room for the page")
            page.finished()
            assertTrue(pass(3000) { fills(tag) || cardOpened() }, "$what: the page is left, and the call is back")
            open.get().finish()
            open.destroy()
            over()
        }

        // The app is open, on its own page with the button.
        app.restart().resume()
        part.way.showsInApp(true)
        val inApp = call(calls[0])
        pass(800)
        assertFalse(cardOpened(), "no card above the page of the app")
        assertTrue(lies(inApp))
        part.way.showsInApp(false)
        assertTrue(pass(3000, ::cardOpened), "that page is left")
        over()

        // Any page of the app, and a finger holds the big button on it.
        val finger = FbPerson(app.get())
        fun touch(action: Int) = SystemClock.uptimeMillis().let { finger.onTouch(MotionEvent.obtain(it, it, action, 10f, 10f, 0)) }
        touch(MotionEvent.ACTION_DOWN)
        call(calls[1])
        pass(1000)
        assertFalse(cardOpened(), "the button is not pulled away from under the finger")
        touch(MotionEvent.ACTION_UP)
        assertTrue(pass(2000, ::cardOpened), "the finger is gone")
        over()
        app.pause().stop()

        // The danger may stand next to this person, too. The phone lies there, locked and dark, and stays so.
        val lock = shadowOf(phone.getSystemService(KeyguardManager::class.java))
        val power = phone.getSystemService(PowerManager::class.java)
        lock.setKeyguardLocked(true)
        shadowOf(power).turnScreenOn(false)
        // First her own tablet: it is only quiet, because a card with less on it than usual would be a trace.
        val hers = """"type":"sos.start","data":{"sosId":"%s","kind":"silent","name":"Zeynep","quiet":true}"""
        val tablet = call(hers, loudest = false)
        pass(1500)
        assertNotNull(note(tablet)).let {
            assertNull(it.fullScreenIntent)
            assertFalse(power.isInteractive, "it stays dark")
            assertFalse(vibrator.isVibrating)
            assertEquals("Başlık" to "Metin", "${it.extras.getCharSequence("android.title")}" to "${it.extras.getCharSequence("android.text")}")
            assertEquals(Notification.VISIBILITY_PUBLIC, it.visibility)
            assertEquals(AlertActivity::class.java.name, shadowOf(it.contentIntent).savedIntent.component?.className)
        }
        part.alerts.over("sos:$tablet")
        shadowOf(power).turnScreenOn(true)
        val lit = call(hers, loudest = false)
        assertTrue(pass(3000) { note(lit)?.fullScreenIntent != null }, "on a lit screen the card comes as always")
        assertFalse(vibrator.isVibrating)
        part.alerts.over("sos:$lit")
        val siren1 = call(""""type":"siren.start","data":{"sirenId":"%s","ringSec":60,"quiet":true}""", loudest = false)
        assertTrue(pass(3000) { note(siren1)?.fullScreenIntent != null })
        assertEquals("Başlık", "${note(siren1)!!.extras.getCharSequence("android.title")}", "a siren that nobody hears is not one that was missed")
        assertFalse(vibrator.isVibrating)
        part.alerts.over("siren:$siren1")
        shadowOf(power).turnScreenOn(false)
        val near = call(""""type":"sos.start","data":{"sosId":"%s","kind":"silent","name":"Zeynep","quiet":true,"neutral":{"title":"Fambrella","body":"Yeni bir mesajın var"}}""", loudest = false)
        pass(1500)
        val there = assertNotNull(note(near))
        assertNull(there.fullScreenIntent)
        assertFalse(cardOpened())
        assertFalse(power.isInteractive)
        assertFalse(vibrator.isVibrating)
        assertNull(there.actions)
        assertTrue(listOf("Zeynep", "Başlık", "Metin").none { it in there.extras.toString() + there.publicVersion.extras }, "it says nothing")
        assertEquals(Notification.GROUP_ALERT_SUMMARY, there.groupAlertBehavior)
        // Nobody has looked for minutes: the same words once more, and this time heard, as any message on this phone.
        val later = Envelope.parse(
            """{"v":1,"id":"later","type":"sos.start","priority":"critical","memberId":"m-$near","notify":{"channel":"sos","sound":"default","title":"Başlık","body":"Metin","tag":"$near"},
            "data":{"sosId":"$near","kind":"silent","name":"Zeynep","quiet":true,"neutral":{"title":"Fambrella","body":"Yeni bir mesajın var"}}}""",
        )!!
        thread(isDaemon = true) { runBlocking { part.alerts.arrived(later) } }
        assertTrue(pass(5000) { note(near)?.groupAlertBehavior == Notification.GROUP_ALERT_ALL }, "it may be heard")
        assertNotNull(note(near)).let {
            assertNotEquals(there.channelId, it.channelId)
            assertNull(it.fullScreenIntent)
            assertFalse(cardOpened())
            assertTrue(listOf("Zeynep", "Başlık", "Metin").none { word -> word in it.extras.toString() + it.publicVersion.extras }, "it still says nothing")
        }
        // A siren may be seen there, but not who else waits.
        val siren = call(calls[0])
        val card2 = Robolectric.buildActivity(AlertActivity::class.java).setup()
        assertTrue(pass(3000) { ring(card2.get()) != null })
        assertFalse(card2.get().reads("Zeynep"), "nothing of it above the lock screen")
        part.alerts.over("siren:$siren")
        assertTrue(pass(3000) { card2.get().isFinishing }, "nor when it is the only one left")
        card2.pause().stop().destroy()
        // A touch asks for the lock first.
        val way = shadowOf(there.contentIntent).savedIntent
        assertEquals(NeutralActivity::class.java.name, way.component?.className)
        // Android asks for the lock only before a page that may not be shown above it. The sign for that is hidden in the SDK.
        fun isAboveLock(page: Class<*>) = phone.packageManager.getActivityInfo(ComponentName(phone, page), 0).flags and 0x800000 != 0
        assertTrue(isAboveLock(AlertActivity::class.java))
        assertFalse(isAboveLock(NeutralActivity::class.java))
        val touched = Robolectric.buildActivity(NeutralActivity::class.java, way).setup()
        pass(1000)
        assertNull(ring(touched.get()), "still locked")
        lock.setKeyguardLocked(false)
        assertTrue(pass(3000) { ring(touched.get()) != null && touched.get().reads("Metin") }, "unlocked: all of it")
        lock.setKeyguardLocked(true)
        touched.pause().stop()
        assertTrue(touched.get().isFinishing, "locked with the page open: the next unlocking does not bring it back")
        touched.destroy()
        lock.setKeyguardLocked(false)
        // Unlocked, and a siren is over: the other one does not come up by itself.
        call(calls[0]).let { id ->
            val card3 = Robolectric.buildActivity(AlertActivity::class.java).setup()
            assertTrue(pass(3000) { ring(card3.get()) != null })
            part.alerts.over("siren:$id")
            assertTrue(pass(3000) { card3.get().isFinishing }, "only a touch opens it")
            card3.pause().stop().destroy()
        }
        over()

        // Whoever looks at the phone during an own silent SOS finds the health card as on any other day, time after time.
        part.healthNotice.follow(DeviceConfig.parse(parseJsonObject("""{"version":1,"healthCard":{"name":"Ayşe","bloodType":"A Rh+"}}""")))
        fun afterDark(): List<Any?> {
            shade.cancelAll()
            shadowOf(power).turnScreenOn(false)
            phone.sendBroadcast(Intent(Intent.ACTION_SCREEN_OFF))
            assertTrue(pass(3000) { note("health") != null }, "the screen went dark: it lies there")
            pass(500)
            assertFalse(cardOpened())
            assertFalse(vibrator.isVibrating)
            assertFalse(power.isInteractive)
            return note("health")!!.let {
                val words = listOf(Notification.EXTRA_TITLE, Notification.EXTRA_TEXT).map { key -> "${it.extras.getCharSequence(key)}" }
                words + listOf(it.channelId, it.visibility, it.flags, it.group, it.groupAlertBehavior, it.sortKey, it.category, it.color, it.actions?.size, it.fullScreenIntent) + shade.activeNotifications.map { one -> one.tag }.sorted()
            }
        }
        val anyDay = List(2) { afterDark() }
        val silent = part.startSos(SosKind.Silent)
        assertTrue(pass(3000) { part.driver.quiet.value })
        assertEquals(anyDay, List(2) { afterDark() })
        part.endSos(silent, SosEnd.Safe)
        part.healthNotice.follow(null)
    }

    private fun Activity.reads(words: String) = views(window.decorView).any { it is TextView && words in it.text }
}
