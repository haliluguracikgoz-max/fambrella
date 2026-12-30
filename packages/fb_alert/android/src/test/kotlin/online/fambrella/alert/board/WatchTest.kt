package online.fambrella.alert.board

import android.app.Application
import android.app.Notification
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import androidx.core.app.NotificationCompat
import java.lang.reflect.Proxy
import java.time.Instant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue
import online.fambrella.alert.Moment
import online.fambrella.alert.PhoneClock
import online.fambrella.alert.card.Around
import online.fambrella.alert.own.OwnNotice
import online.fambrella.alert.own.SosPage
import online.fambrella.alert.ring.Keeper
import online.fambrella.alert.ring.NotesOnDisk
import online.fambrella.alert.ring.Ringer
import online.fambrella.alert.ring.Volume
import online.fambrella.alert.sos.SosRecord
import online.fambrella.core.Envelope
import online.fambrella.core.FbChannel
import online.fambrella.core.FbCoreApi
import online.fambrella.core.Notifier
import online.fambrella.core.Ring
import online.fambrella.core.SosKind
import online.fambrella.core.parseJsonObject
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment

/** What reaches a watch that does not have our app: Android passes on to it whatever is not kept on the phone. */
@RunWith(RobolectricTestRunner::class)
class WatchTest {
    private val app: Application = RuntimeEnvironment.getApplication()
    private val scope = CoroutineScope(Job())
    private val posted = mutableMapOf<String, Notification>()

    private val notes = object : Notifier by nothing() {
        override suspend fun builder(envelope: Envelope, ring: Ring?) = builder(FbChannel.Sos, Ring.Card)

        override fun builder(channel: FbChannel, ring: Ring) = NotificationCompat.Builder(app, "card").setSmallIcon(android.R.drawable.ic_dialog_alert)

        override fun post(tag: String, notification: Notification): Boolean {
            posted[tag] = notification
            return true
        }
    }

    private val core = object : FbCoreApi by nothing() {
        override val notifier = notes

        override fun localized(context: Context) = context

        override fun openIntent(link: String): PendingIntent = PendingIntent.getActivity(app, 0, Intent(), PendingIntent.FLAG_IMMUTABLE)
    }

    private inline fun <reified T : Any> nothing(): T = Proxy.newProxyInstance(T::class.java.classLoader, arrayOf(T::class.java)) { _, method, _ ->
        error("${method.name} is not expected here")
    } as T

    private val now = Moment(1, 5000, 1_798_000_000_000)

    private val phone by lazy {
        val keeper = Keeper(listOf(Volume(app.getSystemService(AudioManager::class.java))), NotesOnDisk(app))
        PhoneAlerts(
            app, core, PhoneClock(app) { Instant.ofEpochMilli(now.wallMs) }, Ringer(app, keeper, scope, {}, { false }, {}),
            { Around(now, "112") }, quiet = { false }, onCrash = {}, isCardOpen = { false },
        )
    }

    @AfterTest fun end() = scope.cancel()

    private fun alert(type: String, data: String, id: String = type): Alert = Alert.of(
        Envelope.parse(
            """{"v":1,"id":"$id","type":"$type","priority":"critical","memberId":"m-zeynep",
               "notify":{"channel":"sos","title":"Arama, mesaj atma","body":"","tag":"t"},"data":$data}""",
        )!!,
        now,
    )!!

    private fun isKeptOnPhone(alert: Alert): Boolean = runBlocking {
        posted.clear()
        assertTrue(phone.show(alert, call = false) { true })
        val notification = posted.getValue("t")
        // With our app on the watch the alert comes from us, and never twice.
        assertEquals("fambrella_alert", NotificationCompat.WearableExtender(notification).bridgeTag)
        NotificationCompat.getLocalOnly(notification)
    }

    @Test fun `a silent SOS never reaches a watch without our app, where it would buzz and light up next to whoever is the danger`() {
        assertTrue(isKeptOnPhone(alert("sos.start", """{"sosId":"o","kind":"silent","comingToken":"c","seenToken":"n"}""")))
        assertTrue(isKeptOnPhone(alert("sos.start", """{"sosId":"o","kind":"silent","quiet":true,"comingToken":"c","seenToken":"n"}""")))
        assertTrue(isKeptOnPhone(alert("sos.start", """{"sosId":"o","kind":"sos","quiet":true,"comingToken":"c","seenToken":"n"}""")))
    }

    @Test fun `what came while this person called for help in silence does not buzz on the wrist afterwards either`() {
        val siren = alert("siren.start", """{"sirenId":"s","answerToken":"a"}""")
        val held = AlertBoard().arrived(siren, hushed = true)[siren.key]!!
        assertTrue(isKeptOnPhone(held))
        // Also one that lay there already, and after a restart of the app.
        assertTrue(isKeptOnPhone(Alert.parse(AlertBoard().arrived(siren).hushed()[siren.key]!!.toJson())!!))
        // The next round of it rings again, so the wrist may know as well.
        val next = alert("siren.start", """{"sirenId":"s","round":2,"answerToken":"a"}""", id = "round-2")
        assertFalse(isKeptOnPhone(AlertBoard().arrived(held).arrived(next)[siren.key]!!))
    }

    @Test fun `of an own silent SOS there is nothing to see, neither here nor on a watch`() {
        val notice = OwnNotice(app, core)
        val page = SosPage("Aile haberdar", disc = SosPage.Disc.Runs(0))
        val sos = SosRecord("o", kind = SosKind.Silent, askedAt = Instant.EPOCH, began = now)
        notice.show(sos, page, call = true)
        assertTrue(posted.isEmpty())
        notice.show(sos.copy(kind = SosKind.Sos), page, call = false)
        assertFalse(NotificationCompat.getLocalOnly(posted.getValue("own-sos")))
    }

    @Test fun `whatever rings out loud may buzz on the wrist as well`() {
        assertFalse(isKeptOnPhone(alert("siren.start", """{"sirenId":"s","answerToken":"a"}""")))
        assertFalse(isKeptOnPhone(alert("sos.start", """{"sosId":"o","kind":"sos","comingToken":"c","seenToken":"n"}""")))
    }
}
