package online.fambrella.widget

import android.app.Application
import android.appwidget.AppWidgetProviderInfo
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.XmlResourceParser
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue
import kotlinx.coroutines.MainScope
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.xmlpull.v1.XmlPullParser

/** What Android reads about the widgets, and what their buttons send. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [37])
internal class ProvidersTest {
    private val context: Application = RuntimeEnvironment.getApplication()

    private fun declared(name: String): XmlResourceParser {
        val receiver = context.packageManager.getReceiverInfo(ComponentName(context, name), PackageManager.GET_META_DATA)
        assertFalse(receiver.exported, name)
        assertTrue(receiver.directBootAware, name)
        val xml = context.resources.getXml(receiver.metaData.getInt("android.appwidget.provider"))
        while (xml.eventType != XmlPullParser.START_TAG) xml.next()
        return xml
    }

    private fun XmlResourceParser.number(name: String) = getAttributeIntValue(ANDROID, name, -1)
    private fun XmlResourceParser.picture(name: String) = getAttributeResourceValue(ANDROID, name, 0)

    /** The widgets on the home screens of everybody hang on these names. */
    private val names = listOf("online.fambrella.widget.FbFamilyWidget", "online.fambrella.widget.FbOkWidget", "online.fambrella.widget.FbSosWidget")

    @Test
    fun `there are three widgets, and none of them wakes the phone`() {
        val found = context.packageManager.queryBroadcastReceivers(Intent("android.appwidget.action.APPWIDGET_UPDATE").setPackage(context.packageName), 0)
        assertEquals(names, found.map { it.activityInfo.name }.sorted())
        for (name in names) assertEquals(0, declared(name).number("updatePeriodMillis"), name)
    }

    @Test
    fun `only the SOS button may lie on the lock screen`() {
        val home = AppWidgetProviderInfo.WIDGET_CATEGORY_HOME_SCREEN
        val (family, ok, sos) = names.map { declared(it).number("widgetCategory") }
        assertEquals(home or AppWidgetProviderInfo.WIDGET_CATEGORY_NOT_KEYGUARD, family)
        assertEquals(home or AppWidgetProviderInfo.WIDGET_CATEGORY_NOT_KEYGUARD, ok)
        assertEquals(home or AppWidgetProviderInfo.WIDGET_CATEGORY_KEYGUARD, sos)
    }

    @Test
    fun `each has a name, a sentence and a picture to choose it by`() {
        for (name in names) {
            val declared = declared(name)
            for (attribute in listOf("description", "previewImage", "previewLayout", "initialLayout")) assertNotEquals(0, declared.picture(attribute), "$name $attribute")
            assertEquals(AppWidgetProviderInfo.RESIZE_BOTH, declared.number("resizeMode"), name)
        }
    }

    // What the buttons send

    private val taps = WidgetTaps(context, FakeCore(context, MainScope()) { Samples.now })
    private val question = Question("ok-1", "help-1", "c-1")

    @Test
    fun `SOS opens the hold screen of this app and starts nothing`() {
        val tap = shadowOf(taps.sos())
        assertTrue(tap.isActivity)
        assertTrue(tap.isImmutable)
        assertEquals("online.fambrella.action.SOS", tap.savedIntent.action)
        assertEquals(context.packageName, tap.savedIntent.`package`)
    }

    @Test
    fun `I am OK and both answers are three different presses`() {
        val presses = listOf(taps.ok(), taps.answer(question, help = false), taps.answer(question, help = true)).map { shadowOf(it) }
        for (press in presses) {
            assertTrue(press.isBroadcast)
            assertTrue(press.isImmutable)
            assertEquals(ComponentName(context, FbPressReceiver::class.java), press.savedIntent.component)
        }
        // Android tells them apart by this and not by what is in them.
        assertEquals(3, presses.map { it.savedIntent.data }.toSet().size)
        val (ok, fine, help) = presses.map { it.savedIntent }
        assertEquals(null, ok.extras)
        assertEquals("ok-1" to false, fine.getStringExtra("token") to fine.getBooleanExtra("help", true))
        assertEquals("help-1" to true, help.getStringExtra("token") to help.getBooleanExtra("help", false))
    }

    private companion object {
        const val ANDROID = "http://schemas.android.com/apk/res/android"
    }
}
