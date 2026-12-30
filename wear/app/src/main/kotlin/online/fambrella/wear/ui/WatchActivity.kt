package online.fambrella.wear.ui

import android.view.KeyEvent
import android.view.MotionEvent
import androidx.activity.ComponentActivity
import online.fambrella.watchlink.SosKind
import online.fambrella.wear.app
import online.fambrella.wear.core.Event

/** What both windows of the app have in common. */
abstract class WatchActivity : ComponentActivity() {
    private var touched = false
    private var pressed = false
    private var silentSent = false

    /** A finger is on the glass or a side button is held. It may be a call for help, so nothing gets in between. */
    val busy: Boolean get() = touched || pressed

    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        touched = event.actionMasked != MotionEvent.ACTION_UP && event.actionMasked != MotionEvent.ACTION_CANCEL
        return super.dispatchTouchEvent(event)
    }

    override fun onPause() {
        super.onPause()
        touched = false
        pressed = false
    }

    /** A side button that the watch leaves to apps sends a silent SOS when it is held, without a sign of it. */
    override fun onKeyDown(keyCode: Int, event: KeyEvent): Boolean {
        if (keyCode !in SIDE_BUTTONS) return super.onKeyDown(keyCode, event)
        pressed = true
        if (event.repeatCount == 0) silentSent = false
        if (!silentSent && event.eventTime - event.downTime >= HOLD_MS) {
            silentSent = true
            app.core.on(Event.StartSos(SosKind.SILENT))
        }
        return true
    }

    override fun onKeyUp(keyCode: Int, event: KeyEvent): Boolean {
        if (keyCode !in SIDE_BUTTONS) return super.onKeyUp(keyCode, event)
        pressed = false
        return true
    }

    private companion object {
        val SIDE_BUTTONS = KeyEvent.KEYCODE_STEM_1..KeyEvent.KEYCODE_STEM_3
    }
}
