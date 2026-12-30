package online.fambrella.core.internal

import android.app.Activity
import android.app.Application
import android.os.PowerManager
import kotlin.test.Test
import kotlin.test.assertEquals
import online.fambrella.core.WithoutPerson
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.android.controller.ActivityController

/** Who has brought a screen of ours: a person, or an alert. */
@RunWith(RobolectricTestRunner::class)
class ScreensTest {
    class App : Activity()
    class Card : Activity(), WithoutPerson

    private val phone: Application = RuntimeEnvironment.getApplication()
    private val power = shadowOf(phone.getSystemService(PowerManager::class.java))
    private val screens = Screens(phone)
    private val came: Int get() = screens.arrivals.value

    private fun <T : Activity> open(kind: Class<T>): ActivityController<T> = Robolectric.buildActivity(kind).create().start().resume()

    private fun ActivityController<*>.leave() = pause().stop()

    /** Restarting starts it as well. */
    private fun ActivityController<*>.back() = restart().resume()

    @Test fun `the card of an alert is there, but nobody has come`() {
        val card = open(Card::class.java)
        assertEquals(true, screens.visible.value)
        assertEquals(0, came)
        card.leave().destroy()
        assertEquals(false, screens.visible.value)
        assertEquals(0, came)
    }

    @Test fun `whoever opens the app has come, and comes again after having left it`() {
        val app = open(App::class.java)
        assertEquals(1, came)
        app.leave()
        app.back()
        assertEquals(2, came)
    }

    @Test fun `the app that lies open below a card does not come back as a person when the card goes`() {
        val app = open(App::class.java)
        app.pause()
        val card = open(Card::class.java)
        app.stop()
        card.pause()
        app.back()
        card.stop().destroy()
        assertEquals(1, came)
        assertEquals(true, screens.visible.value)
    }

    @Test fun `nor when an alert lights a phone on which the app was left open`() {
        val app = open(App::class.java)
        power.setIsInteractive(false)
        app.leave()
        power.setIsInteractive(true)
        app.back()
        assertEquals(1, came)
        app.leave()
        app.back()
        assertEquals(2, came)
    }

    @Test fun `whoever opens the app from the card has come`() {
        val card = open(Card::class.java)
        card.pause()
        open(App::class.java)
        card.stop().destroy()
        assertEquals(1, came)
    }
}
