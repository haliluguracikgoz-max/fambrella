package online.fambrella.core.internal

import android.app.Application
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import online.fambrella.core.Delivery
import online.fambrella.core.Envelope
import online.fambrella.core.R
import online.fambrella.core.internal.notify.Buttons
import online.fambrella.core.internal.notify.Channels
import online.fambrella.core.internal.notify.FacesImpl
import online.fambrella.core.internal.notify.NotifierImpl
import online.fambrella.core.internal.store.Prefs
import org.junit.After
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment

/** The words of what lies there change: one of two medicines was taken in the app, or somebody has pressed a button. */
@RunWith(RobolectricTestRunner::class)
class RewordTest {
    private val app: Application = RuntimeEnvironment.getApplication()
    private val scope = CoroutineScope(Dispatchers.Default)
    private val channels = Channels(app, Prefs(app)).also { it.create(app) }
    private val manager = app.getSystemService(NotificationManager::class.java)
    private val notifier = NotifierImpl(
        app, scope, channels, FacesImpl(app, { error("no picture here") }, scope) { null },
        object : NotifierImpl.Host {
            override fun texts(): Context = app
            override fun quiet() = false
            override fun canRing() = true
            override fun rings() = false
            override fun onHeardLate(envelopeId: String) = Unit
            override fun onPhone(at: Instant) = at.toEpochMilli()
            override fun open(link: String, tag: String?): PendingIntent =
                PendingIntent.getActivity(app, 0, Intent(link), PendingIntent.FLAG_IMMUTABLE)
            override fun onCancelled(tag: String) = Unit
        },
    )

    private val buttons = Buttons(
        notifier,
        object : Buttons.Host {
            override fun texts(): Context = app
            override suspend fun act(token: String, input: String?, button: String, tag: String): Delivery? = null
            override fun onAnswered(envelope: Envelope) = Unit
            override suspend fun later(envelope: Envelope, minutes: Int) = Unit
            override suspend fun stopReminding(tag: String) = Unit
        },
    )

    @After fun end() = scope.cancel()

    private fun reminder(title: String) = Envelope.parse(
        """{"id":"reminder:a:1","type":"reminder.event","priority":"high","notify":{"channel":"calendar","title":"$title","tag":"a"},"data":{"id":"a"}}""",
    )!!

    /** What stands there after the server has answered a press, and for how long. */
    private suspend fun after(answer: String): Pair<String?, Long> {
        notifier.show(reminder("Antibiyotik"))
        buttons.onEnd("a", Delivery.Delivered(Json.parseToJsonElement(answer)))
        val shown = manager.activeNotifications.single { it.tag == "a" }.notification
        return shown.extras.getString("android.text") to shown.timeoutAfter
    }

    private fun titles() = manager.activeNotifications.filter { it.tag == "a" }.map { it.notification.extras.getString("android.title") }

    @Test
    fun `it says the new words in the same place`() = runBlocking {
        notifier.show(reminder("Tansiyon ve Antibiyotik"))
        notifier.reword(reminder("Antibiyotik"))
        assertEquals(listOf<String?>("Antibiyotik"), titles())
    }

    @Test
    fun `whoever has wiped it away does not get it back`() = runBlocking {
        notifier.show(reminder("Tansiyon ve Antibiyotik"))
        notifier.remove("a")
        notifier.reword(reminder("Antibiyotik"))
        assertEquals(emptyList(), titles())
    }

    @Test
    fun `a dose that was taken before says so until somebody has read it`() = runBlocking {
        val already = "Ayşe bu dozu zaten alındı olarak işaretledi, saat 13:10."
        assertEquals(already to 0L, after("""{"ok":true,"counted":false,"reason":"alreadyTaken","message":"$already"}"""))
        assertEquals(listOf<String?>("Antibiyotik"), titles())
    }

    @Test
    fun `an answer that counts goes away by itself`() = runBlocking {
        val sent = app.getString(R.string.fb_core_action_sent)
        assertEquals(sent to 4_000L, after("""{"ok":true,"counted":true}"""))
        assertEquals("Ailene iletildi." to 4_000L, after("""{"ok":true,"message":"Ailene iletildi."}"""))
    }
}
