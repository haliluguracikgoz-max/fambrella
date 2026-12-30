package online.fambrella.wear

import android.app.Application
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.Uri
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import online.fambrella.watchlink.WatchLink
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

/** What Google's services look for in this app. A slip here says nothing: the watch just never hears from the phone. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [37])
class WatchListenerTest {
    private val context: Application = RuntimeEnvironment.getApplication()

    private fun listeners(event: String, path: String): List<ServiceInfo> {
        val intent = Intent("com.google.android.gms.wearable.$event", Uri.parse("wear://node-1$path")).setPackage(context.packageName)
        return context.packageManager.queryIntentServices(intent, 0).map { it.serviceInfo }
    }

    @Test
    fun `every message of the watch starts the listener, also before the first unlock`() {
        val messages = with(WatchLink) { listOf(REFRESH, OK, ASK, ANSWER, SOS_START, SOS_END, SIREN_ANSWER, OPEN) }
        for (path in messages) {
            val listener = listeners("MESSAGE_RECEIVED", path).single()
            assertEquals(WatchListener::class.java.name, listener.name)
            assertTrue(listener.exported)
            assertTrue(listener.directBootAware)
        }
    }

    @Test
    fun `a watch that comes back starts it, too`() {
        assertEquals(1, listeners("CAPABILITY_CHANGED", "/${WatchLink.CAPABILITY_WATCH}").size)
    }

    @Test
    fun `what the phone itself writes does not`() {
        assertEquals(0, listeners("DATA_CHANGED", WatchLink.SUMMARY).size)
        assertEquals(0, listeners("MESSAGE_RECEIVED", WatchLink.RESULT).size)
    }

    @Test
    fun `the watch finds the phone, also in a release build`() {
        assertEquals(listOf(WatchLink.CAPABILITY_PHONE), context.resources.getStringArray(R.array.android_wear_capabilities).asList())
        val kept = context.resources.openRawResource(R.raw.fb_wear_keep).readBytes().decodeToString()
        assertTrue("tools:keep=\"@array/android_wear_capabilities\"" in kept)
    }
}
