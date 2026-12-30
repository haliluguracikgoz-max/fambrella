package online.fambrella.alert.own

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.os.Bundle
import android.os.PowerManager
import androidx.core.view.ViewCompat
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import online.fambrella.alert.R
import online.fambrella.alert.sos.SosRecord
import online.fambrella.alert.ui.FullScreen
import online.fambrella.core.Face
import online.fambrella.core.SosEnd

/**
 * The SOS of this phone, above the lock screen and without the app: a button that has to be held, then who knows about
 * it. The tile, the shortcut and the widget open it. A silent SOS is never shown here: the page looks as if there were
 * none, and whoever holds the button then makes it loud.
 */
internal class SosActivity : FullScreen(), SosPageView.Listener {
    /** What the person is about to do before anything runs. */
    private enum class Step { Rest, Early, Ask }

    private lateinit var pages: SosPages
    private lateinit var view: SosPageView
    private val lock = OwnerLock(this)
    private val step = MutableStateFlow(Step.Rest)

    /** The one that has ended while this page was open. */
    private var ended: SosRecord? = null
    private val driver get() = part.driver

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        pages = SosPages(texts)
        view = SosPageView(texts, look, pages::told, this)
        fill(view) { top, bottom ->
            view.insetTop = top
            view.insetBottom = bottom
        }
        bars(darkSigns = !look.colors.dark, darkSignsBelow = !look.colors.dark)
        ViewCompat.setAccessibilityPaneTitle(view, texts.getString(R.string.fb_alert_sos_word))
        scope.launch {
            // Before that nobody can know whether somebody is signed in, or whether an SOS runs already.
            withTimeoutOrNull(READY_MS) {
                part.core.awaitReady()
                driver.awaitRestored()
            }
            if (savedInstanceState == null) opened(intent)
            // Some news is that nothing has happened for a while.
            val time = flow { while (true) { emit(Unit); delay(REFRESH_MS) } }
            combine(driver.current, driver.byHand, step, time) { _, _, _, _ -> page() }.collect(view::show)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        opened(intent)
    }

    /** Perhaps with a button of the notification. Without anybody to tell, the emergency number is all there is. */
    private fun opened(intent: Intent) {
        ended = null
        val text = intent.getStringExtra(TEXT)
        when {
            text != null -> onButton(SosPage.Does.Text(text))
            intent.getBooleanExtra(EMERGENCY, false) || isNobody() -> part.dialler.emergency(this)
        }
    }

    private fun isNobody() = running() == null && part.core.session.value == null

    private fun running(): SosRecord? = driver.current.value?.takeIf { it.loud && !it.over }

    private fun page(): SosPage {
        driver.current.value?.takeIf { it.loud }?.let { ended = if (it.over) it else null }
        val running = running()
        val over = ended
        val around = part.sosAround()
        val holdMs = part.core.config.value?.sos?.holdMs?.toLong() ?: HOLD_MS
        return when {
            running != null -> pages.running(running, around)
            over != null -> pages.over(over, around.online)
            isNobody() -> pages.nobody(around.emergency)
            step.value == Step.Ask -> pages.ask(around, holdMs)
            else -> pages.rest(around, holdMs, early = step.value == Step.Early)
        }
    }

    // What the person does

    override fun onHeld() {
        step.value = Step.Rest
        ended = null
        part.startSos()
    }

    override fun onEarly() {
        step.value = Step.Early
        view.postDelayed({ if (step.value == Step.Early) step.value = Step.Rest }, EXPLAIN_MS)
    }

    /** The disc was touched by somebody who cannot hold it, or it shows the emergency number. */
    override fun onTap() {
        if (isNobody()) part.dialler.emergency(this) else step.value = Step.Ask
    }

    override fun onButton(does: SosPage.Does) {
        when (does) {
            SosPage.Does.Start -> onHeld()
            SosPage.Does.Emergency -> part.dialler.emergency(this)
            SosPage.Does.Safe -> safe()
            SosPage.Does.Mistake -> {
                ended?.let {
                    driver.end(it.shownId, SosEnd.Mistake)
                    ended = it.copy(ending = it.ending?.copy(reason = SosEnd.Mistake))
                }
                view.show(page())
            }
            is SosPage.Does.Text -> part.textByHand(this, does.key)
            SosPage.Does.Close -> if (step.value == Step.Ask) step.value = Step.Rest else back()
        }
    }

    /** Nobody else may say that all is well. */
    private fun safe() {
        val id = running()?.id ?: return
        scope.launch {
            if (lock.ask(texts.getString(R.string.fb_alert_owner_title)) != OwnerCheck.Cancelled) driver.end(id, SosEnd.Safe)
        }
    }

    override fun onCall(phone: String) = part.dialler.call(this, phone)

    override fun photo(face: Face, sizePx: Int, use: (Bitmap) -> Unit) {
        if (face.photoUrl != null) scope.launch { use(part.core.faces.load(face, sizePx)) }
    }

    @Deprecated("The one way that also exists without androidx.activity")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        lock.onResult(requestCode, resultCode)
    }

    /** When the phone is put away, the page goes too, or it would lie above the lock screen for ever. A running SOS stays. */
    override fun onStop() {
        super.onStop()
        if (running() == null && !getSystemService(PowerManager::class.java).isInteractive) finishAndRemoveTask()
    }

    override fun onDestroy() {
        lock.cancel()
        super.onDestroy()
    }

    companion object {
        /** For the widget and the shortcut. */
        const val ACTION = "online.fambrella.action.SOS"
        private const val EMERGENCY = "emergency"
        private const val TEXT = "text"
        private const val READY_MS = 3000L
        private const val REFRESH_MS = 1000L
        private const val EXPLAIN_MS = 3000L
        private const val HOLD_MS = 2000L

        fun intent(context: Context): Intent =
            Intent(ACTION).setClass(context, SosActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION)

        /** Shows it now. Only possible while a screen of the app is visible. */
        fun start(context: Context): Boolean = runCatching { context.startActivity(intent(context)) }.isSuccess

        /** For a notification or a tile. */
        fun pending(context: Context, emergency: Boolean = false, text: String? = null): PendingIntent {
            val intent = intent(context).putExtra(EMERGENCY, emergency).putExtra(TEXT, text)
            // Android tells two of them apart by this number, not by what is in them.
            val number = if (emergency) 1 else if (text != null) 2 else 0
            return PendingIntent.getActivity(context, number, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        }
    }
}
