package online.fambrella.core.internal

import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import androidx.core.app.NotificationCompat
import java.time.Instant
import java.util.Locale
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import online.fambrella.core.Envelope
import online.fambrella.core.internal.notify.Channels
import online.fambrella.core.internal.notify.FacesImpl
import online.fambrella.core.internal.notify.NotifierImpl
import online.fambrella.core.internal.store.Prefs
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.GraphicsMode

/** What Android is given to show when somebody has written. It says by itself who that was. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ConversationTest {
    private val phone: Application = RuntimeEnvironment.getApplication()
    private var texts: Context = phone
    private val channels = Channels(phone, Prefs(phone)).apply { create(phone) }
    private val scope = CoroutineScope(Dispatchers.Unconfined)
    private val notifier = NotifierImpl(
        phone, scope, channels, FacesImpl(phone, { OkHttpClient() }, scope) { null },
        object : NotifierImpl.Host {
            override fun texts() = texts
            override fun quiet() = false
            override fun canRing() = true
            override fun rings() = false
            override fun onHeardLate(envelopeId: String) = Unit
            override fun onPhone(at: Instant) = at.toEpochMilli()
            override fun open(link: String, tag: String?): PendingIntent =
                PendingIntent.getActivity(phone, 0, Intent(), PendingIntent.FLAG_IMMUTABLE)
            override fun onCancelled(tag: String) = Unit
        },
    )

    private fun message(id: String, from: String, body: String, title: String = "Bizimkiler", unread: Int = 1, note: String? = null) =
        assertNotNull(
            Envelope.parse(
                """{"v":1,"id":"$id","type":"chat.message","familyId":"f","memberId":"m-$from","at":"2026-12-31T08:00:0$unread.000Z",
                "expiresAt":"2027-01-07T08:00:00.000Z","priority":"normal","notify":{"channel":"chat","title":"$title","body":"$body",
                ${note?.let { "\"note\":\"$it\"," }.orEmpty()}"tag":"chat:c","link":"/chat/c","sound":"default",
                "face":{"name":"$from","colorIndex":2,"photoUrl":null},"actions":[]},
                "data":{"conversationId":"c","messageId":"$id","unread":$unread}}""",
            ),
        )

    private fun show(envelope: Envelope): Notification = runBlocking {
        assertTrue(notifier.show(envelope))
        val manager = phone.getSystemService(NotificationManager::class.java)
        manager.activeNotifications.single { it.tag == "chat:c" }.notification
    }

    private val Notification.title get() = extras.getCharSequence(Notification.EXTRA_TITLE).toString()
    private val Notification.text get() = extras.getCharSequence(Notification.EXTRA_TEXT).toString()
    private val Notification.note get() = extras.getCharSequence(Notification.EXTRA_SUB_TEXT)?.toString()
    private val Notification.talk get() = assertNotNull(NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(this))
    private val Notification.said get() = talk.messages.map { "${it.person?.name}: ${it.text}" }

    private fun times(name: String, text: String) = Regex(Regex.escape(name)).findAll(text).count()

    @Test fun `in the family the name stands beside the words once, and nowhere else`() {
        val shown = show(message("1", "Mehmet", "Ekmek var m\u0131?"))
        assertEquals(listOf("Mehmet: Ekmek var m\u0131?"), shown.said)
        assertEquals("Bizimkiler", shown.talk.conversationTitle.toString())
        assertTrue(shown.talk.isGroupConversation)
        // What a watch or a car shows, which knows nothing of conversations.
        assertEquals("Ekmek var m\u0131?", shown.text)
        assertEquals(1, times("Mehmet", "${shown.title} ${shown.text}"), shown.title)
        assertEquals(1, times("Bizimkiler", shown.title), shown.title)
    }

    @Test fun `between two people it is the title, and there is no other`() {
        val shown = show(message("1", "Mehmet", "Sesli mesaj, 0:18", title = "Mehmet"))
        assertEquals(listOf("Mehmet: Sesli mesaj, 0:18"), shown.said)
        assertNull(shown.talk.conversationTitle)
        assertFalse(shown.talk.isGroupConversation)
        assertEquals("Mehmet", shown.title)
        assertEquals("Sesli mesaj, 0:18", shown.text)
    }

    @Test fun `everybody keeps their own words, and nobody counts what stands there`() {
        show(message("1", "Mehmet", "Bir"))
        show(message("2", "Zeynep", "\u0130ki", unread = 2, note = "1 okunmam\u0131\u015f mesaj daha"))
        val shown = show(message("3", "Mehmet", "\u00dc\u00e7", unread = 3, note = "2 okunmam\u0131\u015f mesaj daha"))
        assertEquals(listOf("Mehmet: Bir", "Zeynep: \u0130ki", "Mehmet: \u00dc\u00e7"), shown.said)
        assertEquals(listOf("m-Mehmet", "m-Zeynep", "m-Mehmet"), shown.talk.messages.map { it.person?.key })
        assertNull(shown.note)
    }

    @Test fun `what this phone has not shown is counted in small`() {
        val shown = show(message("3", "Mehmet", "\u00dc\u00e7", unread = 3, note = "2 okunmam\u0131\u015f mesaj daha"))
        assertEquals("2 okunmam\u0131\u015f mesaj daha", shown.note)
        assertEquals("\u00dc\u00e7", shown.text)
    }

    @Test fun `the same message once more, as with its photo, keeps those before it`() {
        show(message("1", "Mehmet", "Bir"))
        val second = message("2", "Zeynep", "\u0130ki", unread = 2, note = "1 okunmam\u0131\u015f mesaj daha")
        show(second)
        val again = show(second)
        assertEquals(listOf("Mehmet: Bir", "Zeynep: \u0130ki"), again.said)
        assertNull(again.note)
    }

    @Test fun `a locked phone that hides contents says in every language neither who nor what`() {
        val seen = listOf("tr", "en", "fr", "de", "es", "pt", "ar").map { lang ->
            texts = phone.createConfigurationContext(Configuration(phone.resources.configuration).apply { setLocale(Locale.forLanguageTag(lang)) })
            val shown = show(message(lang, "Mehmet", "Ekmek var m\u0131?", unread = 3, note = "2 daha"))
            assertEquals(Notification.VISIBILITY_PRIVATE, shown.visibility)
            val public = assertNotNull(shown.publicVersion)
            assertNull(NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(public))
            assertNull(public.note)
            "${public.title}: ${public.text}".also { line ->
                for (secret in listOf("Mehmet", "Bizimkiler", "Ekmek", "daha")) assertFalse(secret in line, line)
            }
        }
        assertEquals(7, seen.toSet().size, seen.toString())
    }
}
