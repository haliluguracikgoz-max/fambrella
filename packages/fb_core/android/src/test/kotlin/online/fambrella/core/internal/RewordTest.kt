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
import online.fambrella.core.Envelope
import online.fambrella.core.internal.notify.Channels
import online.fambrella.core.internal.notify.FacesImpl
import online.fambrella.core.internal.notify.NotifierImpl
import online.fambrella.core.internal.store.Prefs
import org.junit.After
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment

/** The words of a reminder that lies there change, for example because one of two medicines was taken in the app. */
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

    @After fun end() = scope.cancel()

    private fun reminder(title: String) = Envelope.parse(
        """{"id":"reminder:a:1","type":"reminder.event","priority":"high","notify":{"channel":"calendar","title":"$title","tag":"a"},"data":{"id":"a"}}""",
    )!!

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
}
