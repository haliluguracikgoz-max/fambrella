package online.fambrella.alert.ui

import android.app.Activity
import android.app.ActivityOptions
import android.app.PendingIntent
import android.content.Context
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.text.TextUtils
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewTreeObserver
import android.view.WindowManager
import android.view.accessibility.AccessibilityManager
import android.window.OnBackInvokedDispatcher
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import online.fambrella.alert.AlertPart
import online.fambrella.core.FbPerson

/** A screen of our own that needs no Flutter and shows above the lock screen, in the language of the app. */
internal abstract class FullScreen : Activity() {
    protected val scope = MainScope()
    protected lateinit var part: AlertPart
    protected lateinit var texts: Context
    protected lateinit var look: Look

    /** Whether there is something to see. Before that the screen stays as it was, see [fill]. */
    protected var isFilled = false

    /** Whether this page is only for whoever can unlock the phone. */
    protected open val behindLock = false

    /** Whose touches are a sign that the person of this phone is there. */
    protected open val person: FbPerson? by lazy { FbPerson(this) }

    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        person?.onTouch(event)
        return super.dispatchTouchEvent(event)
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        person?.onKey(event)
        return super.dispatchKeyEvent(event)
    }

    override fun dispatchGenericMotionEvent(event: MotionEvent): Boolean {
        person?.onMotion(event)
        return super.dispatchGenericMotionEvent(event)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        part = AlertPart.get(this)
        texts = part.core.localized(this)
        look = Look(texts)
        aboveLock(!behindLock)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        if (Build.VERSION.SDK_INT >= 33) onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, ::back)
    }

    protected fun aboveLock(on: Boolean) {
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(on)
            setTurnScreenOn(on)
        } else {
            @Suppress("DEPRECATION")
            val flags = WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            if (on) window.addFlags(flags) else window.clearFlags(flags)
        }
    }

    /** Fills the screen with [view], also behind the bars of Android. [insets] says how much of it they cover. */
    protected fun fill(view: View, insets: (top: Int, bottom: Int) -> Unit) {
        // The app may speak another language than the phone.
        view.layoutDirection = TextUtils.getLayoutDirectionFromLocale(look.locale)
        ViewCompat.setOnApplyWindowInsetsListener(view) { _, all ->
            val bars = all.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            insets(bars.top, bars.bottom)
            view.requestLayout()
            WindowInsetsCompat.CONSUMED
        }
        setContentView(view)
        person?.listenToReader()
        // An empty sheet above the lock screen would be the first thing one sees of an alarm. But nobody waits for long.
        val untilMs = SystemClock.uptimeMillis() + FILLED_MS
        view.viewTreeObserver.addOnPreDrawListener(object : ViewTreeObserver.OnPreDrawListener {
            override fun onPreDraw(): Boolean {
                if (!isFilled && SystemClock.uptimeMillis() < untilMs) return false
                view.viewTreeObserver.removeOnPreDrawListener(this)
                return true
            }
        })
    }

    /** Dark or light signs in the status bar, and in the navigation bar. */
    protected fun bars(darkSigns: Boolean, darkSignsBelow: Boolean) = WindowCompat.getInsetsController(window, window.decorView).run {
        isAppearanceLightStatusBars = darkSigns
        isAppearanceLightNavigationBars = darkSignsBelow
    }

    /** The screen stays on, and bright so that it can be found. */
    protected fun shine(on: Boolean) {
        if (on) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        window.attributes = window.attributes.apply {
            screenBrightness = if (on) WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_FULL else WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
        }
    }

    /** Opens a page of the app. On a locked phone the person unlocks it first. */
    protected fun open(link: String) = part.dialler.unlocked(this) { send(part.core.openIntent(link)) }

    private fun send(intent: PendingIntent) {
        // Since Android 14 a visible app has to say that it wants to open something, even something of its own.
        val options = if (Build.VERSION.SDK_INT < 34) null else ActivityOptions.makeBasic()
            .setPendingIntentBackgroundActivityStartMode(ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED).toBundle()
        runCatching { startIntentSender(intent.intentSender, null, 0, 0, 0, options) }
    }

    protected open fun back() = finishAndRemoveTask()

    override fun onResume() {
        super.onResume()
        // Whoever cannot see the screen has to be able to hear what it says.
        part.ringer.softer = getSystemService(AccessibilityManager::class.java).isTouchExplorationEnabled
    }

    override fun onPause() {
        part.ringer.softer = false
        super.onPause()
    }

    override fun onStart() {
        super.onStart()
        part.front = this
    }

    override fun onStop() {
        if (part.front === this) part.front = null
        super.onStop()
        part.healthNotice.uncovered()
    }

    @Deprecated("Only called before Android 13")
    override fun onBackPressed() = back()

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    private companion object {
        const val FILLED_MS = 500L
    }
}
