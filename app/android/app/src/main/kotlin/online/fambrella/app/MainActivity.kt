package online.fambrella.app

import android.content.pm.ApplicationInfo
import android.os.Bundle
import android.view.KeyEvent
import android.view.MotionEvent
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import online.fambrella.core.FbPerson

class MainActivity : FlutterActivity() {
    // Only a touch or a key says that a person is there. What a screen reader does comes from Dart.
    private val person by lazy { FbPerson(this) }

    /**
     * Every app on the phone may start this one, and Flutter takes orders from the intent: the page to begin with, the
     * function to run, an engine that is not there, over which the whole process falls. Nobody we know sends any.
     */
    override fun onCreate(savedInstanceState: Bundle?) {
        val isForDevelopers = applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
        if (!isForDevelopers) intent.replaceExtras(null as Bundle?)
        super.onCreate(savedInstanceState)
    }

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

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "fambrella/map")
            .setMethodCallHandler { call, result ->
                if (call.method != "read") {
                    result.notImplemented()
                    return@setMethodCallHandler
                }
                val width = call.argument<Int>("width") ?: 0
                val height = call.argument<Int>("height") ?: 0
                val points = call.argument<IntArray>("points") ?: IntArray(0)
                result.success(MapPixels.read(window.decorView, width, height, points))
            }
    }
}
