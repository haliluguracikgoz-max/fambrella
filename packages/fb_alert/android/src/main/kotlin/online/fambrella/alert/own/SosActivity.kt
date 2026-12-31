package online.fambrella.alert.own

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.os.Bundle
import android.os.PowerManager
import androidx.core.view.ViewCompat
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.coroutines.yield
import online.fambrella.alert.R
import online.fambrella.alert.Standing
import online.fambrella.alert.sos.SosRecord
import online.fambrella.alert.sos.trace
import online.fambrella.alert.ui.FullScreen
import online.fambrella.core.Face
import online.fambrella.core.Reach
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
    private val explained = Runnable { step.compareAndSet(Step.Early, Step.Rest) }
    private val story = SosStory()

    /** Before that nobody can know whether somebody is signed in, or whether an SOS runs already. */
    private val isReady = MutableStateFlow(false)
    private val driver get() = part.driver

    /** The person has gone from here to a call or to the SMS app. */
    private var calls = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        part.way.enter(this)
        // The end of an SOS must not look like the button for a moment.
        if (savedInstanceState == null) intent.getStringExtra(ENDED)?.let(story::tells)
        pages = SosPages(texts)
        view = SosPageView(texts, look, pages::told, this)
        fill(view) { top, bottom ->
            view.insetTop = top
            view.insetBottom = bottom
        }
        bars(darkSigns = !look.colors.dark, darkSignsBelow = !look.colors.dark)
        ViewCompat.setAccessibilityPaneTitle(view, texts.getString(R.string.fb_alert_sos_word))
        scope.launch(start = CoroutineStart.UNDISPATCHED) {
            withTimeoutOrNull(READY_MS) {
                part.core.awaitReady()
                driver.awaitRestored()
            }
            // Somebody may have paid on another phone a minute ago.
            val hope = if (part.standing() == Standing.Off) launch { part.askAgain() } else null
            isReady.value = true
            view.show(page())
            isFilled = true
            hope?.join()
            // The dialler needs a screen that is there.
            yield()
            if (savedInstanceState == null) opened(intent)
        }
        // If that takes longer, the button is there all the same and works.
        view.show(page())
        scope.launch {
            // Some news is that nothing has happened for a while.
            val time = flow { while (true) { emit(Unit); delay(REFRESH_MS) } }
            val config = part.core.config
            combine(listOf(isReady, driver.current, driver.byHand, step, config, time)) { page() }.collect {
                view.show(it)
                traceNews()
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        opened(intent)
    }

    /** Perhaps with a button of the notification. Without anybody to tell, the emergency number is all there is. */
    private fun opened(intent: Intent) {
        story.forget()
        val text = intent.getStringExtra(TEXT)
        val ended = intent.getStringExtra(ENDED)
        when {
            ended != null -> {
                story.tells(ended)
                view.show(page())
            }
            text != null -> onButton(SosPage.Does.Text(text))
            intent.getBooleanExtra(EMERGENCY, false) || isHelpless() -> emergency()
        }
    }

    /** An SOS would reach nobody, so the page offers the emergency number instead. One that runs already goes on. */
    private fun isHelpless() = isReady.value && running() == null && part.standing() != Standing.On

    private fun running(): SosRecord? = story.running(driver.current.value)

    private var traced: String? = null

    private fun traceNews() {
        val people = running()?.people ?: return
        fun count(vararg of: Reach) = people.count { it.reach in of }
        val news = "reached ${count(Reach.Reached, Reach.Seen, Reach.Coming)}, seen ${count(Reach.Seen, Reach.Coming)}, coming ${count(Reach.Coming)}"
        if (news != traced) trace("page shows $news")
        traced = news
    }

    private fun page(): SosPage {
        val running = running()
        val over = story.end
        val around = part.sosAround()
        val holdMs = part.core.config.value?.sos?.holdMs?.toLong() ?: HOLD_MS
        return when {
            running != null -> pages.running(running, around)
            over != null -> pages.over(over, around)
            isHelpless() -> if (part.standing() == Standing.Off) pages.off(around.emergency) else pages.nobody(around.emergency)
            else -> (if (step.value == Step.Ask) pages.ask(around, holdMs) else pages.rest(around, holdMs, early = step.value == Step.Early))
                // Before it is known who will be told, the page does not say that it is nobody.
                .let { if (isReady.value) it else it.copy(line = null) }
        }
    }

    // What the person does

    override fun onHeld() {
        trace("held")
        step.value = Step.Rest
        story.forget()
        part.startSos()
    }

    override fun onEarly() {
        step.value = Step.Early
        view.removeCallbacks(explained)
        view.postDelayed(explained, EXPLAIN_MS)
    }

    /** The disc was touched by somebody who cannot hold it, or it shows the emergency number. */
    override fun onTap() {
        if (isHelpless()) emergency() else step.value = Step.Ask
    }

    override fun onButton(does: SosPage.Does) {
        when (does) {
            SosPage.Does.Start -> onHeld()
            SosPage.Does.Emergency -> emergency()
            SosPage.Does.Safe -> safe()
            SosPage.Does.Mistake -> {
                story.end?.let {
                    driver.end(it.shownId, SosEnd.Mistake)
                    story.end = it.copy(ending = it.ending?.copy(reason = SosEnd.Mistake))
                }
                view.show(page())
            }
            is SosPage.Does.Text -> {
                calls = true
                part.textByHand(this, does.key)
            }
            SosPage.Does.Licence -> part.dialler.unlocked(this) { runCatching { part.core.openIntent(LICENCE).send() } }
            SosPage.Does.Close -> if (step.value == Step.Ask) step.value = Step.Rest else back()
        }
    }

    private fun emergency() {
        calls = true
        part.dialler.emergency(this)
    }

    /** Nobody else may say that all is well. */
    private fun safe() {
        val id = running()?.id ?: return
        scope.launch {
            if (lock.ask(texts.getString(R.string.fb_alert_owner_title)) != OwnerCheck.Cancelled) driver.end(id, SosEnd.Safe)
        }
    }

    override fun onCall(phone: String) {
        calls = true
        part.dialler.call(this, phone)
    }

    override fun photo(face: Face, sizePx: Int, use: (Bitmap) -> Unit) {
        if (face.photoUrl != null) scope.launch { use(part.core.faces.load(face, sizePx)) }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        lock.onResult(requestCode, resultCode)
    }

    override fun onStart() {
        // Before Android says that a screen of ours is visible.
        part.way.enter(this)
        calls = false
        super.onStart()
    }

    /** When the phone is put away, the page goes too, or it would lie above the lock screen for ever. A running SOS stays. */
    override fun onStop() {
        super.onStop()
        part.way.leave(this, toCall = calls && !isFinishing)
        if (running() == null && !getSystemService(PowerManager::class.java).isInteractive) finishAndRemoveTask()
    }

    override fun onDestroy() {
        lock.cancel()
        part.way.leave(this)
        super.onDestroy()
    }

    companion object {
        /** For the widget and the shortcut. */
        const val ACTION = "online.fambrella.action.SOS"
        private const val LICENCE = "/licence"
        private const val EMERGENCY = "emergency"
        private const val TEXT = "text"
        private const val ENDED = "ended"
        private const val READY_MS = 3000L
        private const val REFRESH_MS = 1000L
        private const val EXPLAIN_MS = 3000L
        private const val HOLD_MS = 2000L

        fun intent(context: Context): Intent =
            Intent(ACTION).setClass(context, SosActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION)

        /** Shows it now, or with [ended] how that one has ended. Only possible while a screen of the app is visible. */
        fun start(context: Context, ended: String? = null): Boolean =
            runCatching { context.startActivity(intent(context).putExtra(ENDED, ended)) }.isSuccess

        /** For a notification or a tile. */
        fun pending(context: Context, emergency: Boolean = false, text: String? = null): PendingIntent {
            val intent = intent(context).putExtra(EMERGENCY, emergency).putExtra(TEXT, text)
            // Android tells two of them apart by this number, not by what is in them.
            val number = if (emergency) 1 else if (text != null) 2 else 0
            return PendingIntent.getActivity(context, number, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        }
    }
}
