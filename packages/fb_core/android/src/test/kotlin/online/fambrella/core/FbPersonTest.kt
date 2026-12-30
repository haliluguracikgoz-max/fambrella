package online.fambrella.core

import android.app.Activity
import android.app.Instrumentation
import android.os.Bundle
import android.os.SystemClock
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityManager
import kotlin.test.Test
import kotlin.test.assertEquals
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf

/** Whether somebody is there, or only a screen. */
@RunWith(RobolectricTestRunner::class)
class FbPersonTest {
    /** Like every screen of ours: it passes on what arrives. */
    class Page : Activity() {
        var signs = 0
        val person = FbPerson(this) { signs++ }
        lateinit var button: View

        override fun onCreate(savedInstanceState: Bundle?) {
            super.onCreate(savedInstanceState)
            button = View(this).apply { setOnClickListener {} }
            setContentView(button)
            person.listenToReader()
        }

        override fun dispatchTouchEvent(event: MotionEvent) = person.onTouch(event).let { super.dispatchTouchEvent(event) }
        override fun dispatchKeyEvent(event: KeyEvent) = person.onKey(event).let { super.dispatchKeyEvent(event) }
        override fun dispatchGenericMotionEvent(event: MotionEvent) = person.onMotion(event).let { super.dispatchGenericMotionEvent(event) }
    }

    class Listening : Activity() {
        var called = 0

        override fun onUserInteraction() {
            called++
        }
    }

    private val opened = Robolectric.buildActivity(Page::class.java).setup()
    private val page = opened.get()
    private val reader = shadowOf(page.getSystemService(AccessibilityManager::class.java))

    private fun touch(action: Int, source: Int = InputDevice.SOURCE_TOUCHSCREEN): MotionEvent {
        val now = SystemClock.uptimeMillis()
        return MotionEvent.obtain(now, now, action, 5f, 5f, 0).also { it.source = source }
    }

    @Test fun `a screen that opens, lights up, goes dark and comes back is nobody`() {
        assertEquals(0, page.signs)
        repeat(3) { opened.pause().stop().restart().resume().visible() }
        opened.windowFocusChanged(false).windowFocusChanged(true)
        assertEquals(0, page.signs)
    }

    @Test fun `another screen that opens on top is nobody, although Android calls it an interaction`() {
        val other = Robolectric.buildActivity(Listening::class.java).setup().get()
        Instrumentation().callActivityOnUserLeaving(other)
        assertEquals(1, other.called, "this is why onUserInteraction is not used")
        Instrumentation().callActivityOnUserLeaving(page)
        assertEquals(0, page.signs)
    }

    @Test fun `a finger is a person, once for each touch`() {
        page.dispatchTouchEvent(touch(MotionEvent.ACTION_DOWN))
        page.dispatchTouchEvent(touch(MotionEvent.ACTION_MOVE))
        page.dispatchTouchEvent(touch(MotionEvent.ACTION_UP))
        assertEquals(1, page.signs)
    }

    @Test fun `so is a key, but not what a car sends when it connects`() {
        page.dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_VOLUME_DOWN))
        page.dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_UP, KeyEvent.KEYCODE_VOLUME_DOWN))
        assertEquals(1, page.signs)
        page.dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_MEDIA_PLAY))
        page.dispatchKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE))
        assertEquals(1, page.signs)
    }

    @Test fun `whoever explores the screen with a screen reader is a person`() {
        page.dispatchGenericMotionEvent(touch(MotionEvent.ACTION_HOVER_ENTER))
        assertEquals(0, page.signs, "without a screen reader nothing hovers over a phone")
        reader.setEnabled(true)
        reader.setTouchExplorationEnabled(true)
        page.dispatchGenericMotionEvent(touch(MotionEvent.ACTION_HOVER_ENTER))
        page.dispatchGenericMotionEvent(touch(MotionEvent.ACTION_HOVER_MOVE))
        assertEquals(1, page.signs)
        page.dispatchGenericMotionEvent(touch(MotionEvent.ACTION_HOVER_ENTER, InputDevice.SOURCE_MOUSE))
        assertEquals(1, page.signs)
    }

    @Test fun `so is a click without a touch, but not what the reader looks at by itself`() {
        reader.setEnabled(true)
        page.button.sendAccessibilityEvent(AccessibilityEvent.TYPE_VIEW_ACCESSIBILITY_FOCUSED)
        page.button.sendAccessibilityEvent(AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED)
        assertEquals(0, page.signs)
        page.button.performClick()
        assertEquals(1, page.signs)
    }
}
