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
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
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

/** Somebody has left a family, was taken out of it, or it was deleted. */
@RunWith(RobolectricTestRunner::class)
class FamilyOverTest {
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

    @After fun end() = scope.cancel()

    private val laid = mutableSetOf<String>()

    private fun lay(type: String, tag: String, family: String?, link: String = "/home", priority: String = "high") = runBlocking {
        laid += tag
        val about = family?.let { "\"$it\"" }
        notifier.show(
            Envelope.parse(
                """{"id":"e-$tag","type":"$type","priority":"$priority","familyId":$about,
                "notify":{"channel":"family","title":"Zeynep","body":"okula vardı","tag":"$tag","link":"$link"}}""",
            )!!,
        )
    }

    private fun left(vararg families: String): Set<String> = runBlocking {
        notifier.removeFamilies(setOf(*families))
        manager.activeNotifications.mapNotNull { it.tag }.toSet() intersect laid
    }

    @Test
    fun `its news goes, that of the other family stays`() {
        lay("place.arrived", "arrived", "f-1")
        lay("chat.message", "chat", "f-1")
        lay("siren.start", "siren", "f-1", priority = "critical")
        lay("place.arrived", "aunt", "f-2")
        assertEquals(setOf("aunt"), left("f-1"))
    }

    @Test
    fun `whoever still needs help stays until the server says that it is over`() {
        lay("sos.start", "running", "f-1", priority = "critical")
        lay("sos.end", "over", "f-1")
        assertEquals(setOf("running"), left("f-1"))
    }

    @Test
    fun `what the phone reminds of by itself names its family in the link`() {
        lay("reminder.dose", "dose", null, link = "/meds/d-1?family=f-1")
        lay("reminder.event", "event", null, link = "/calendar/e-1?family=f-2")
        assertEquals(setOf("event"), left("f-1"))
    }

    @Test
    fun `the message that it is over stays, and so does what is about the person`() {
        lay("family.over", "last-word", null)
        lay("session.new", "sign-in", null, link = "/settings/phones")
        assertEquals(setOf("last-word", "sign-in"), left("f-1"))
    }

    @Test
    fun `whoever listens for the end of a notification hears of it, so that a siren stops`() = runBlocking {
        val ended = mutableListOf<String>()
        scope.launch(Dispatchers.Unconfined, CoroutineStart.UNDISPATCHED) { notifier.over.collect(ended::add) }
        lay("siren.start", "siren", "f-1", priority = "critical")
        left("f-1")
        assertEquals(listOf("siren"), ended)
    }
}
