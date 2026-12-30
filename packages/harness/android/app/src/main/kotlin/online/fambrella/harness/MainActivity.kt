package online.fambrella.harness

import android.view.KeyEvent
import android.view.MotionEvent
import io.flutter.embedding.android.FlutterActivity
import online.fambrella.core.FbPerson

class MainActivity : FlutterActivity() {
    // Only a touch or a key says that a person is there. What a screen reader does comes from Dart.
    private val person by lazy { FbPerson(this) }

    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        person.onTouch(event)
        return super.dispatchTouchEvent(event)
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        person.onKey(event)
        return super.dispatchKeyEvent(event)
    }

    override fun dispatchGenericMotionEvent(event: MotionEvent): Boolean {
        person.onMotion(event)
        return super.dispatchGenericMotionEvent(event)
    }
}
