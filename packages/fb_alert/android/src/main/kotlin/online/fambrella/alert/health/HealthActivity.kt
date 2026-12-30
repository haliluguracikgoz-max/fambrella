package online.fambrella.alert.health

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.PowerManager
import android.view.WindowManager
import androidx.core.view.ViewCompat
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import online.fambrella.alert.ui.FullScreen
import online.fambrella.alert.ui.Look
import online.fambrella.core.FbPerson
import online.fambrella.core.WithoutPerson

/** The card on the locked phone. It needs no internet and no unlocking, also right after a restart. */
internal class HealthActivity : FullScreen(), HealthView.Listener, WithoutPerson {
    /** Whoever reads this card has found the phone. Its owner may be unwell. */
    override val person: FbPerson? = null

    private lateinit var view: HealthView

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        texts = part.health.texts(this)
        look = Look(texts)
        view = HealthView(texts, look, this)
        fill(view) { top, bottom ->
            view.insetTop = top
            view.insetBottom = bottom
        }
        bars(darkSigns = false, darkSignsBelow = false)
        ViewCompat.setAccessibilityPaneTitle(view, part.health.title(texts))
        scope.launch(start = CoroutineStart.UNDISPATCHED) {
            withTimeoutOrNull(READY_MS) { part.core.awaitReady() }
            launch { view.photo = part.health.photo(look.px(64f)) }
            part.core.config.map(part.health::page).distinctUntilChanged().collect { page ->
                if (page == null) return@collect finishAndRemoveTask()
                view.show(page)
                isFilled = true
            }
        }
        // Long enough to read it with both hands busy.
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        scope.launch {
            delay(ON_MS)
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    override val callsAtOnce: Boolean get() = part.dialler.callsAtOnce

    override fun onCall(phone: String) = part.dialler.call(this, phone)

    override fun onEmergency() = part.dialler.emergency(this)

    /** When the phone is put away, the card goes too, or it would lie above the lock screen for ever. */
    override fun onStop() {
        super.onStop()
        if (!getSystemService(PowerManager::class.java).isInteractive) finishAndRemoveTask()
    }

    companion object {
        private const val READY_MS = 3000L
        private const val ON_MS = 120_000L

        fun pending(context: Context): PendingIntent = PendingIntent.getActivity(
            context, 0, Intent(context, HealthActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }
}
