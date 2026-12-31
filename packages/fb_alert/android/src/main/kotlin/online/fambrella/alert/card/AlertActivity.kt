package online.fambrella.alert.card

import android.app.KeyguardManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.KeyEvent
import androidx.core.view.ViewCompat
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.coroutines.yield
import online.fambrella.alert.board.Alert
import online.fambrella.alert.board.AlertBoard
import online.fambrella.alert.own.OwnWay
import online.fambrella.alert.own.SosActivity
import online.fambrella.alert.ring.Tune
import online.fambrella.alert.ui.CardView
import online.fambrella.alert.ui.FullScreen
import online.fambrella.alert.ui.Palette
import online.fambrella.core.ActivityKind
import online.fambrella.core.Face
import online.fambrella.core.WithoutPerson

/**
 * The card of the most urgent alert, above the lock screen and everything else. It only shows what the board says:
 * whatever is pressed goes there, and the screen follows. When there is no card left, it ends.
 *
 * Of a neutral alert it shows nothing, on an unlocked phone neither: that opens only when somebody touches its
 * notification, see [NeutralActivity].
 */
internal open class AlertActivity : FullScreen(), WithoutPerson {
    private lateinit var view: CardView
    private lateinit var cards: Cards
    private var shown: Card? = null
    private val alerts get() = part.alerts

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (isInTheWay(intent)) return finishAndRemoveTask()
        cards = Cards(texts)
        view = CardView(texts, look)
        fill(view) { top, bottom ->
            view.insetTop = top
            view.insetBottom = bottom
        }
        // Without a detour where nothing has to be waited for: the first picture is the card.
        scope.launch(start = CoroutineStart.UNDISPATCHED) {
            alerts.awaitRestored()
            if (savedInstanceState == null) take(intent)
            render(alerts.board.value)
            // A card also says how long ago something was.
            val time = flow { while (true) { emit(Unit); delay(REFRESH_MS) } }
            combine(alerts.board, time) { board, _ -> board }.collect(::render)
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (isInTheWay(intent)) return finishAndRemoveTask()
        scope.launch(start = CoroutineStart.UNDISPATCHED) { take(intent) }
    }

    /**
     * Android has opened it by itself, in the same moment in which the person went to their own SOS. Whoever touches the
     * notification gets it all the same.
     */
    private fun isInTheWay(intent: Intent) = intent.data == null && part.way.now != OwnWay.State.Free

    /** Opened from a notification, perhaps with one of its buttons. */
    private suspend fun take(intent: Intent) {
        val key = intent.data?.schemeSpecificPart ?: return
        if (behindLock && !unlocked()) return
        val press = Press.of(intent) ?: return alerts.picked(key)
        // The dialler and the question for the lock need a screen that is there.
        yield()
        press(key, press)
    }

    /** Android asks for the lock before it opens such a page. But that takes a moment to go, and not every maker asks. */
    private suspend fun unlocked(): Boolean = withTimeoutOrNull(UNLOCKING_MS) {
        while (isLocked()) delay(LOOK_MS)
        true
    } ?: false

    /** What of the board may be seen here and now. */
    private fun mine(board: AlertBoard) = if (behindLock && !isLocked()) board else board.inPublic()

    private fun render(board: AlertBoard) {
        val card = cards.top(mine(board), part.around()) ?: return finishAndRemoveTask()
        if (part.front === this) part.cardSeen()
        shine(board.sounding != null)
        if (card == shown) return
        val another = card.key != shown?.key || card.title != shown?.title
        shown = card
        // A siren may come while the neutral page is open, and fills the screen as always. Before anything can be seen.
        if (behindLock) aboveLock(board[card.key]?.isNeutral != true)
        view.show(card, ::photo) { press(card.key, it) }
        isFilled = true
        // A screen reader reads the title of what has just appeared.
        if (another) ViewCompat.setAccessibilityPaneTitle(view, card.title)
        bars(darkSigns = !card.danger || look.colors.onSos == Palette.INK, darkSignsBelow = !look.colors.dark)
    }

    override fun onStart() {
        super.onStart()
        part.cardSeen()
        // Meanwhile somebody may have locked the phone, and not everything may be seen there.
        if (isFilled) render(alerts.board.value)
    }

    override fun onStop() {
        super.onStop()
        // Whoever unlocks the phone next may not be alone. It opens again only when somebody touches its notification.
        if (alerts.board.value[shown?.key]?.isNeutral == true) finishAndRemoveTask()
    }

    private fun photo(face: Face, sizePx: Int, use: (android.graphics.Bitmap) -> Unit) {
        if (face.photoUrl != null) scope.launch { use(part.core.faces.load(face, sizePx)) }
    }

    private fun press(key: String, press: Press) {
        part.core.reportActivity(ActivityKind.Answer)
        when (press) {
            is Press.Answer -> {
                // Goes on when this screen is gone. The board already says so when launch returns.
                part.core.scope.launch(start = CoroutineStart.UNDISPATCHED) { part.press(key, press) }
                if (press.id == Alert.COMING && !isLocked()) onMyWay(key)
            }
            Press.AllWell, Press.GetHelp -> part.core.scope.launch(start = CoroutineStart.UNDISPATCHED) { part.press(key, press) }
            is Press.Call -> { alerts.silenced(key); part.dialler.call(this, press.phone) }
            Press.Emergency -> { alerts.silenced(key); part.dialler.emergency(this) }
            is Press.Open -> { alerts.silenced(key); open(press.link) }
            Press.StartSos -> part.startSos()
            Press.OwnSos -> SosActivity.start(this)
            is Press.Pick -> alerts.picked(press.key)
            Press.Close -> alerts.closed(key)
        }
    }

    /** From here on the map in the app is what is needed. On a locked phone the card stays instead. */
    private fun onMyWay(key: String) {
        val link = alerts.board.value[key]?.message?.notify?.link ?: return
        open(link)
        alerts.closed(key)
    }

    private fun isLocked() = getSystemService(KeyguardManager::class.java).isKeyguardLocked

    /** Puts the card away. Not while a siren looks for this phone, nor during a countdown: nobody may do that by accident. */
    override fun back() {
        val top = mine(alerts.board.value).top ?: return super.back()
        if (top.phase != Alert.Phase.Ringing || !Tune.of(top.kind).insists) alerts.closed(top.key)
    }

    /** The volume keys stop the sound, as with a call. */
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val sounding = alerts.board.value.sounding
        if (sounding == null || event.keyCode !in VOLUME) return super.dispatchKeyEvent(event)
        person?.onKey(event)
        if (event.action == KeyEvent.ACTION_DOWN && !Tune.of(sounding.kind).insists) alerts.silenced(sounding.key)
        return true
    }

    companion object {
        private const val REFRESH_MS = 30_000L
        private const val UNLOCKING_MS = 10_000L
        private const val LOOK_MS = 50L
        private val VOLUME = setOf(KeyEvent.KEYCODE_VOLUME_UP, KeyEvent.KEYCODE_VOLUME_DOWN, KeyEvent.KEYCODE_VOLUME_MUTE)

        private fun intent(context: Context, page: Class<out AlertActivity> = AlertActivity::class.java): Intent = Intent(context, page)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION)

        /** Shows the card now. Only possible while a screen of the app is visible. */
        fun start(context: Context): Boolean = runCatching { context.startActivity(intent(context)) }.isSuccess

        /** Shows the most urgent card, or the one of [key], or does what a button in its notification says. */
        fun pending(context: Context, key: String? = null, place: Int = 0, press: Press? = null): PendingIntent {
            val intent = intent(context)
            key?.let { intent.setData(Uri.fromParts("fb", it, press?.let { "$place" })) }
            press?.putInto(intent)
            return pending(context, intent)
        }

        /** Shows the neutral alert of [key], after the lock of the phone. */
        fun neutral(context: Context, key: String): PendingIntent =
            pending(context, intent(context, NeutralActivity::class.java).setData(Uri.fromParts("fb", key, null)))

        private fun pending(context: Context, intent: Intent) =
            PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
}
