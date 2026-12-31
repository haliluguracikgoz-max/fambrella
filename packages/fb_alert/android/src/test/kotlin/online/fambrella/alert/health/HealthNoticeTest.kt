package online.fambrella.alert.health

import android.app.Application
import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.os.Looper
import androidx.core.app.NotificationCompat
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue
import online.fambrella.alert.emergency.Dialler
import online.fambrella.alert.nothing
import online.fambrella.core.DeviceConfig
import online.fambrella.core.FbChannel
import online.fambrella.core.FbCoreApi
import online.fambrella.core.Notifier
import online.fambrella.core.Ring
import online.fambrella.core.parseJsonObject
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf

/** The way to the health card on the lock screen of a phone that writes out only what is new. */
@RunWith(RobolectricTestRunner::class)
class HealthNoticeTest {
    private val app: Application = RuntimeEnvironment.getApplication()
    private val shade = app.getSystemService(NotificationManager::class.java)
    private val laid = mutableListOf<Notification>()
    private var hushed = false

    private val core = object : FbCoreApi by nothing() {
        override val notifier = object : Notifier by nothing() {
            override fun builder(channel: FbChannel, ring: Ring) =
                NotificationCompat.Builder(app, channelId(channel, ring)).setSmallIcon(android.R.drawable.ic_dialog_info)

            override fun channelId(channel: FbChannel, ring: Ring) = "${channel.id}.$ring"

            override fun post(tag: String, notification: Notification): Boolean {
                laid += notification
                shade.notify(tag, 1, notification)
                return true
            }

            override fun cancel(tag: String) = shade.cancel(tag, 1)
        }
    }
    private val notice = HealthNotice(app, core, Health(app, core, Dialler(app))) { hushed }

    @AfterTest fun end() = notice.follow(null)

    private fun config(version: Int, card: Boolean = true): DeviceConfig = DeviceConfig.parse(
        parseJsonObject("""{"version":$version,"healthCard":${if (card) """{"name":"Ayşe","bloodType":"A Rh+"}""" else "null"}}"""),
    )!!

    private fun happens(action: String) {
        app.sendBroadcast(Intent(action))
        shadowOf(Looper.getMainLooper()).idle()
    }

    private val keyguard = shadowOf(app.getSystemService(KeyguardManager::class.java))

    /** The screen comes on, and Android says that somebody is there: at once where there is no lock screen. */
    private fun unlock(from: Boolean = true) {
        keyguard.setKeyguardLocked(from)
        happens(Intent.ACTION_SCREEN_ON)
        keyguard.setKeyguardLocked(false)
        happens(Intent.ACTION_USER_PRESENT)
    }

    private fun dark() = happens(Intent.ACTION_SCREEN_OFF)

    @Test fun `it is new on the lock screen again, once after every unlocking`() {
        notice.follow(config(1))
        assertEquals(1, laid.size)
        unlock()
        assertEquals(1, laid.size)
        dark()
        assertEquals(2, laid.size)
        unlock()
        dark()
        assertEquals(3, laid.size)
    }

    @Test fun `what has come to the locked phone is not pushed aside by it`() {
        notice.follow(config(1))
        unlock()
        dark()
        // A message has lit the screen for a moment, several times.
        repeat(3) { dark() }
        // Nor by a change of the settings, which has nothing to do with the card.
        notice.follow(config(2))
        assertEquals(2, laid.size)
    }

    @Test fun `whoever has read it, or answered a siren above the lock screen, finds it there again`() {
        notice.follow(config(1))
        unlock()
        dark()
        keyguard.setKeyguardLocked(true)
        notice.uncovered()
        assertEquals(3, laid.size, "at once")
        repeat(3) { dark() }
        assertEquals(4, laid.size, "and once more in the dark")
        // Not before the siren is answered.
        shade.notify("alert", 7, core.notifier.builder(FbChannel.Sos, Ring.Alarm).build())
        notice.uncovered()
        assertEquals(4, laid.size)
        shade.cancel("alert", 7)
        dark()
        assertEquals(5, laid.size)
        // On a phone in use there is no lock screen to lay it on.
        keyguard.setKeyguardLocked(false)
        notice.uncovered()
        dark()
        assertEquals(5, laid.size)
    }

    @Test fun `a phone without any lock screen is not unlocked each time it lights up`() {
        notice.follow(config(1))
        repeat(3) {
            unlock(from = false)
            dark()
        }
        assertEquals(1, laid.size)
    }

    @Test fun `an alert that nobody has answered comes before it`() {
        for ((channel, ring) in listOf(FbChannel.Sos to Ring.Card, FbChannel.Sos to Ring.Alarm, FbChannel.Checkin to Ring.Channel, FbChannel.Safety to Ring.Channel)) {
            laid.clear()
            shade.cancelAll()
            notice.follow(config(1))
            shade.notify("alert", 7, core.notifier.builder(channel, ring).build())
            unlock()
            dark()
            assertEquals(1, laid.size, "$channel")
            // Afterwards it does not take another unlocking.
            shade.cancel("alert", 7)
            dark()
            assertEquals(2, laid.size, "$channel")
        }
    }

    @Test fun `during an own silent SOS nothing on the phone changes`() {
        notice.follow(config(1))
        hushed = true
        unlock()
        dark()
        assertEquals(1, laid.size)
        hushed = false
        dark()
        assertEquals(2, laid.size)
    }

    @Test fun `only for whoever has switched it on`() {
        notice.follow(config(1, card = false))
        unlock()
        dark()
        assertTrue(laid.isEmpty())
        notice.follow(config(2))
        assertEquals(1, shade.activeNotifications.size)
        notice.follow(config(3, card = false))
        assertEquals(0, shade.activeNotifications.size)
        unlock()
        dark()
        assertEquals(1, laid.size)
    }

    @Test fun `it hears of the unlocking, which Android's lock screen sends as an app of its own`() {
        notice.follow(config(1))
        val ears = shadowOf(app).registeredReceivers.single { it.intentFilter.hasAction(Intent.ACTION_USER_PRESENT) }
        assertTrue(ears.flags and Context.RECEIVER_EXPORTED != 0)
    }

    @Test fun `whoever wipes it off gets it back`() {
        notice.follow(config(1))
        shade.cancelAll()
        unlock()
        dark()
        assertEquals(1, shade.activeNotifications.size)
    }

    @Test fun `it never makes a sound, moves the phone, lights the screen or goes to a watch`() {
        notice.follow(config(1))
        unlock()
        dark()
        for (one in laid) {
            assertTrue(NotificationCompat.getLocalOnly(one))
            assertTrue(one.flags and Notification.FLAG_ONLY_ALERT_ONCE != 0)
            // Android neither sounds nor pulses for it: only the heading of its group could, and that has nothing to say.
            assertEquals(Notification.GROUP_ALERT_SUMMARY, one.groupAlertBehavior)
            assertFalse(one.flags and Notification.FLAG_GROUP_SUMMARY != 0)
            assertNull(one.fullScreenIntent)
            @Suppress("DEPRECATION")
            assertTrue(one.sound == null && one.vibrate == null && one.defaults == 0)
        }
    }
}
