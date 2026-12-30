package online.fambrella.core

import android.app.Activity
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityManager
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/**
 * Knows when a person does something on a screen of ours: touches it, presses a key, or clicks through a screen reader.
 * Only that is a sign that somebody is well. An alert opens its card by itself and lights the phone, also for somebody who
 * lies on the floor, and the server would take it for the answer to "İyi misin?" and tell nobody.
 *
 * Every screen that a person uses has one and passes on what arrives in `dispatchTouchEvent`, `dispatchKeyEvent` and
 * `dispatchGenericMotionEvent`. `onUserInteraction` is not enough: Android also calls it when any other screen opens on
 * top, for example the alarm clock.
 */
class FbPerson internal constructor(private val screen: Activity, private val isThere: () -> Unit) {
    constructor(screen: Activity) : this(screen, { FbCore.impl(screen).onTouched(screen) })

    fun onTouch(event: MotionEvent) {
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                _isTouching.value = true
                isThere()
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> _isTouching.value = false
        }
    }

    fun onKey(event: KeyEvent) {
        // A car or a headset sends these by itself as soon as it is connected.
        if (event.action == KeyEvent.ACTION_DOWN && event.keyCode !in MEDIA) isThere()
    }

    /** While a screen reader explores by touch, a finger arrives here and not as a touch. */
    fun onMotion(event: MotionEvent) {
        if (event.actionMasked != MotionEvent.ACTION_HOVER_ENTER || !event.isFromSource(InputDevice.SOURCE_TOUCHSCREEN)) return
        if (screen.getSystemService(AccessibilityManager::class.java).isTouchExplorationEnabled) isThere()
    }

    /** A screen reader clicks without a touch. Call it once the screen has its content; Flutter's pages tell it themselves. */
    fun listenToReader() {
        screen.window.decorView.accessibilityDelegate = object : View.AccessibilityDelegate() {
            override fun onRequestSendAccessibilityEvent(host: ViewGroup, child: View, event: AccessibilityEvent): Boolean {
                if (event.eventType in CLICKS) isThere()
                return super.onRequestSendAccessibilityEvent(host, child, event)
            }
        }
    }

    companion object {
        private val _isTouching = MutableStateFlow(false)

        /**
         * A finger lies on a screen of ours, perhaps on a button that has to be held. The end can get lost with the
         * screen, so nobody may wait for it for ever.
         */
        val isTouching: StateFlow<Boolean> = _isTouching

        private val MEDIA = (KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE..KeyEvent.KEYCODE_MEDIA_FAST_FORWARD) +
            (KeyEvent.KEYCODE_MEDIA_PLAY..KeyEvent.KEYCODE_MEDIA_RECORD)
        private val CLICKS = setOf(AccessibilityEvent.TYPE_VIEW_CLICKED, AccessibilityEvent.TYPE_VIEW_LONG_CLICKED)
    }
}

/**
 * A screen that comes without the person of this phone: the card of an alert opens by itself, and the health card is
 * opened by whoever has found the phone. That it is there says nothing about them.
 */
interface WithoutPerson
