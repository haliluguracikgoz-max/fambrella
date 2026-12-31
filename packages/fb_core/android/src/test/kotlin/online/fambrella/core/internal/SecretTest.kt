package online.fambrella.core.internal

import android.app.Application
import android.app.Notification
import android.app.NotificationManager
import android.os.Looper
import java.lang.reflect.Proxy
import kotlin.concurrent.thread
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import online.fambrella.core.AlertPort
import online.fambrella.core.DeviceSession
import online.fambrella.core.FbCore
import online.fambrella.core.OwnSos
import online.fambrella.core.R
import online.fambrella.core.SosKind
import online.fambrella.core.SosStage
import online.fambrella.core.internal.notify.ServiceNotice.Look
import online.fambrella.core.internal.notify.ServiceNotice.Mood
import online.fambrella.core.internal.service.FbCoreService
import online.fambrella.core.internal.service.ServiceHostImpl
import online.fambrella.core.internal.store.Prefs
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ServiceController

/**
 * The whole core during a silent SOS. Whoever holds the phone sees a protection that is stopped or runs, as they or its
 * owner have left it, and never that something goes on below.
 */
@RunWith(RobolectricTestRunner::class)
class SecretTest {
    private class Alert : AlertPort by Proxy.newProxyInstance(
        AlertPort::class.java.classLoader, arrayOf(AlertPort::class.java), { _, method, _ -> error(method.name) },
    ) as AlertPort {
        override val quiet = MutableStateFlow(false)
        override val sos = MutableStateFlow<OwnSos?>(null)

        /** In the order of the plugin. */
        fun runs(kind: SosKind) {
            quiet.value = kind == SosKind.Silent
            sos.value = OwnSos("s", kind, java.time.Instant.EPOCH, SosStage.Sent, emptyList())
        }

        fun isOver() {
            quiet.value = false
            sos.value = null
        }
    }

    private val phone: Application = RuntimeEnvironment.getApplication()
    private val prefs = Prefs(phone.createDeviceProtectedStorageContext()).apply { look = Look(Mood.Connected, listOf("Konumun 3 kişiyle paylaşılıyor"), "/sharing").write() }
    private val core = CoreImpl(phone)
    private val alert = Alert()
    private val watching = CoroutineScope(Dispatchers.Unconfined)

    /** Every state that the app, the widgets and the watch were told of. */
    private val told = mutableListOf<Boolean>()
    private var service: ServiceController<FbCoreService>? = null

    /** The one that Android shows for as long as the service runs. */
    private val notification: Notification?
        get() = shadowOf(phone.getSystemService(NotificationManager::class.java)).getNotification(ServiceHostImpl.NOTIFICATION_ID)
    private val Notification.title get() = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()
    private fun text(id: Int) = core.localized(phone).getString(id)

    /** Lets everything run that is due, and gives the threads of the core the time for it. */
    private fun settle(ms: Long = 700, until: () -> Boolean = { false }) {
        val end = System.nanoTime() + ms * 1_000_000
        while (System.nanoTime() < end && !until()) {
            shadowOf(Looper.getMainLooper()).idle()
            Thread.sleep(20)
        }
    }

    private fun wait(block: suspend () -> Unit) = thread { runBlocking { block() } }.let { settle(20_000) { !it.isAlive } }

    /** Android does what the core has asked for. */
    private fun start() {
        service = Robolectric.buildService(FbCoreService::class.java).create().startCommand(0, 1)
        settle()
    }

    private fun isStopping() = shadowOf(phone).nextStoppedService != null

    @BeforeTest fun signIn() {
        FbCore::class.java.getDeclaredField("instance").apply { isAccessible = true }.set(null, core)
        core.start()
        core.ports.alert = alert
        wait {
            core.awaitReady()
            core.configure(DeviceSession("http://127.0.0.1:1", "d", "t", "tr"))
        }
        watching.launch { core.looksPaused.collect { told += it } }
    }

    @AfterTest fun end() {
        watching.cancel()
        service?.destroy()
        FbCore::class.java.getDeclaredField("instance").apply { isAccessible = true }.set(null, null)
    }

    @Test fun `on a stopped phone the one notification that cannot be avoided says that it is off, like everything else`() {
        wait { core.pause() }
        assertTrue(core.paused.value)
        alert.runs(SosKind.Silent)
        settle(5000) { !core.paused.value }
        assertEquals(false, core.paused.value, "the SOS has everything it needs")
        start()
        val shown = assertNotNull(notification)
        assertEquals("Koruma kapalı", shown.title)
        assertNull(shown.extras.getCharSequence(Notification.EXTRA_TEXT))
        assertNull(shown.actions)
        assertEquals(Notification.VISIBILITY_SECRET, shown.visibility)
        alert.isOver()
        settle(5000) { core.paused.value }
        assertTrue(isStopping())
        assertEquals("Koruma kapalı", notification?.title, "not even for the last moment")
        assertEquals(listOf(false, true), told)
    }

    @Test fun `who stops the protection meanwhile sees it stopped at once, and nothing changes by itself when the SOS is over`() {
        start()
        assertEquals("Ailene bağlı", notification?.title)
        alert.runs(SosKind.Silent)
        settle()
        assertEquals("Ailene bağlı", notification?.title)
        wait { core.pause() }
        settle()
        assertEquals(listOf(false, true), told)
        assertEquals(false, core.paused.value, "it goes on below")
        val shown = assertNotNull(notification)
        assertEquals("Koruma kapalı", shown.title)
        assertEquals(Notification.VISIBILITY_SECRET, shown.visibility)
        assertEquals(false, isStopping())
        alert.isOver()
        settle(5000) { core.paused.value }
        assertEquals(listOf(false, true), told)
        assertEquals("Koruma kapalı", notification?.title)
        assertTrue(isStopping())
    }

    @Test fun `who starts it again meanwhile sees that at once, too`() {
        wait { core.pause() }
        alert.runs(SosKind.Silent)
        settle(5000) { !core.paused.value }
        start()
        core.resume()
        settle(5000) { !core.looksPaused.value }
        settle()
        assertEquals(listOf(false, true, false), told)
        val shown = assertNotNull(notification)
        assertEquals("Ailene bağlı", shown.title)
        assertEquals("Konumun 3 kişiyle paylaşılıyor", shown.extras.getCharSequence(Notification.EXTRA_TEXT)?.toString())
        assertEquals(Notification.VISIBILITY_PUBLIC, shown.visibility)
        alert.isOver()
        settle()
        assertEquals(listOf(false, true, false), told)
        assertEquals(false, core.paused.value)
    }

    @Test fun `who signs out meanwhile sees that, and nothing of a stopped protection`() {
        wait { core.pause() }
        alert.runs(SosKind.Silent)
        settle(5000) { !core.paused.value }
        start()
        wait { core.clear() }
        settle()
        assertEquals(listOf(false, true, false), told)
        assertEquals(text(R.string.fb_core_service_leaving), notification?.title)
        assertEquals(Notification.VISIBILITY_SECRET, notification?.visibility)
        alert.isOver()
        settle()
        assertEquals(listOf(false, true, false), told)
    }

    @Test fun `a loud one is for everybody to see, also when it was silent before`() {
        wait { core.pause() }
        alert.runs(SosKind.Silent)
        settle(5000) { !core.paused.value }
        start()
        alert.runs(SosKind.Sos)
        settle(5000) { !core.looksPaused.value }
        settle()
        assertEquals(listOf(false, true, false), told)
        assertEquals("Ailene bağlı", notification?.title)
        assertEquals(Notification.VISIBILITY_PUBLIC, notification?.visibility)
        alert.isOver()
        settle(5000) { core.paused.value }
        assertEquals(listOf(false, true, false, true), told)
    }

    @Test fun `an app that was ended in the list of active apps goes on looking so, until the person comes or the SOS is loud`() {
        prefs.ended = true
        alert.runs(SosKind.Silent)
        settle(5000) { core.looksPaused.value }
        assertTrue(core.looksPaused.value)
        assertEquals(false, core.paused.value)
        alert.runs(SosKind.Sos)
        settle(5000) { !core.looksPaused.value }
        assertEquals(false, core.looksPaused.value)
        assertEquals(false, prefs.ended)
    }
}
