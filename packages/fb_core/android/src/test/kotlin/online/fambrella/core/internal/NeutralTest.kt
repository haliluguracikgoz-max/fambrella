package online.fambrella.core.internal

import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import online.fambrella.core.Envelope
import online.fambrella.core.FbChannel
import online.fambrella.core.Ring
import online.fambrella.core.internal.notify.Channels
import online.fambrella.core.internal.notify.FacesImpl
import online.fambrella.core.internal.notify.NotifierImpl
import online.fambrella.core.internal.store.Prefs
import org.junit.After
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment

/** Somebody has called for help in silence, and the danger may stand next to this phone as well. */
@RunWith(RobolectricTestRunner::class)
class NeutralTest {
    private val app: Application = RuntimeEnvironment.getApplication()
    private val scope = CoroutineScope(Dispatchers.Default)
    private val manager = app.getSystemService(NotificationManager::class.java)
    private val notifier = NotifierImpl(
        app, scope, Channels(app, Prefs(app)).also { it.create(app) }, FacesImpl(app, { error("no picture here") }, scope) { null },
        object : NotifierImpl.Host {
            override fun texts(): Context = app
            override fun quiet() = false
            override fun canRing() = false
            override fun rings() = false
            override fun onHeardLate(envelopeId: String) = Unit
            override fun onPhone(at: Instant) = at.toEpochMilli()
            override fun open(link: String, tag: String?): PendingIntent =
                PendingIntent.getActivity(app, 0, Intent(link), PendingIntent.FLAG_IMMUTABLE)
            override fun onCancelled(tag: String) = Unit
        },
    )
    private val name = app.applicationInfo.loadLabel(app.packageManager).toString()

    @After fun end() = scope.cancel()

    private fun sos(quiet: Boolean, more: String = "", sound: String = "none") = Envelope.parse(
        """{"id":"e","type":"sos.start","priority":"critical","familyId":"f-1","notify":{"channel":"sos","title":"Arama, mesaj atma",
        "body":"Zeynep sessiz SOS gönderdi.","tag":"sos:s","sound":"$sound","link":"/sos/s","face":{"name":"Zeynep","color":4},
        "actions":[{"id":"show","label":"Konumu göster","kind":"link","link":"/sos/s"}]},
        "data":{"sosId":"s","name":"Zeynep","kind":"silent","place":"Okul","quiet":$quiet$more}}""",
    )!!

    private fun Notification.title() = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()

    private fun Notification.text() = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()

    private fun lies(tag: String) = manager.activeNotifications.single { it.tag == tag }.notification

    @Test
    fun `it says neither who has called nor for what, not even in what Android keeps`() = runBlocking {
        assertTrue(notifier.show(sos(quiet = true, more = ""","neutral":{}""")))
        val shown = lies("sos:s")
        for (n in listOf(shown, shown.publicVersion)) {
            assertEquals(name to null, n.title() to n.text())
            assertNull(n.actions)
            assertNull(n.getLargeIcon())
            for (word in listOf("Zeynep", "SOS", "mesaj", "Okul", "Konumu")) assertFalse(word in n.extras.toString(), word)
        }
        assertEquals(Notification.VISIBILITY_PRIVATE, shown.visibility)
        assertTrue(NotificationCompat.getLocalOnly(shown))
        assertNull(shown.fullScreenIntent)
        // The heading of its group would say "Emergency alerts".
        assertEquals(name, lies("fambrella.one:sos:s").title())
    }

    @Test
    fun `it says the neutral words of the server when there are some`() = runBlocking {
        notifier.show(sos(quiet = true, more = ""","neutral":{"title":"Bir haber var","body":"Açmak için dokun"}"""))
        for (n in listOf(lies("sos:s"), lies("sos:s").publicVersion)) assertEquals("Bir haber var" to "Açmak için dokun", n.title() to n.text())
    }

    @Test
    fun `when nobody has looked for minutes it sounds as any message does here, and says no more than before`() = runBlocking {
        val words = ""","neutral":{"title":"Fambrella","body":"Yeni bir mesajın var"}"""
        val still = notifier.builder(sos(quiet = true, more = words), Ring.Card).build()
        assertEquals(notifier.channelId(FbChannel.Sos, Ring.Card), still.channelId)
        assertEquals(Notification.GROUP_ALERT_SUMMARY, still.groupAlertBehavior)
        val heard = notifier.builder(sos(quiet = true, more = words, sound = "default"), Ring.Card).build()
        assertEquals(notifier.channelId(FbChannel.Chat), heard.channelId)
        assertEquals(Notification.GROUP_ALERT_ALL, heard.groupAlertBehavior)
        for (n in listOf(heard, heard.publicVersion)) assertEquals("Fambrella" to "Yeni bir mesajın var", n.title() to n.text())
        assertTrue(NotificationCompat.getLocalOnly(heard))
        assertNull(heard.fullScreenIntent)
        // Only this one: any other goes the way it always went.
        assertEquals(notifier.channelId(FbChannel.Sos, Ring.Card), notifier.builder(sos(quiet = false, sound = "default"), Ring.Card).build().channelId)
    }

    @Test
    fun `without those words it looks as always, quiet or not, because less than usual would be a trace`() = runBlocking {
        for (quiet in listOf(false, true)) {
            val shown = notifier.builder(sos(quiet = quiet), Ring.Card).build()
            assertEquals("Arama, mesaj atma" to "Zeynep sessiz SOS gönderdi.", shown.title() to shown.text())
            assertEquals(Notification.VISIBILITY_PUBLIC, shown.visibility)
            assertEquals(1, shown.actions.size)
            assertNotNull(shown.getLargeIcon())
            // Only the sound, the vibration and the light are missing, and it stays on this device.
            assertEquals(if (quiet) Notification.GROUP_ALERT_SUMMARY else Notification.GROUP_ALERT_ALL, shown.groupAlertBehavior)
            assertEquals(quiet, NotificationCompat.getLocalOnly(shown))
        }
    }

    @Test
    fun `also a message on the other devices of the person looks as always and is not heard`() = runBlocking {
        fun message(more: String) = Envelope.parse(
            """{"id":"m","type":"chat.message","priority":"high","familyId":"f-1","notify":{"channel":"chat","title":"Mehmet","body":"Neredesin?",
            "tag":"chat:c","sound":"default","link":"/chat/c","face":{"name":"Mehmet","color":5}},"data":{"chatId":"c"$more}}""",
        )!!
        val usual = notifier.builder(message("")).build()
        val quiet = notifier.builder(message(""","quiet":true""")).build()
        assertEquals(usual.title() to usual.text(), quiet.title() to quiet.text())
        assertEquals(usual.channelId, quiet.channelId)
        assertEquals(Notification.GROUP_ALERT_SUMMARY, quiet.groupAlertBehavior)
    }
}
