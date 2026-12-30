package online.fambrella.widget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.os.UserManager
import android.util.SizeF
import android.widget.RemoteViews
import androidx.core.os.BundleCompat
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.sqrt
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import online.fambrella.core.Discretion
import online.fambrella.core.Face
import online.fambrella.core.FbCoreApi
import online.fambrella.core.SosKind
import online.fambrella.core.SosStage
import online.fambrella.core.isSignedIn

/** Draws the widgets that lie on the home screen, each in all the sizes it can have there. */
internal class Widgets(
    private val context: Context,
    private val core: FbCoreApi,
    private val presses: Presses,
    private val calls: Calls,
) {
    private val manager: AppWidgetManager? = context.getSystemService(AppWidgetManager::class.java)
    private val discretion = Discretion.of(core)
    private val turn = Mutex()

    /** What each widget shows. The same again is not drawn again. */
    private val shown = ConcurrentHashMap<Int, Shown>()

    private data class Shown(val scene: Scene, val sizes: List<SizeF>, val look: List<Any>)

    /** The photos that were asked for last, and on which connection. */
    @Volatile private var asked: Pair<Set<Face>, Instant>? = null

    /** What all pictures of one round have in common. */
    private class Drawing(val views: WidgetViews, val look: List<Any>)

    /** The widgets that have a picture of ours. */
    fun shown(): Set<Int> = shown.keys

    /** Draws these again the next time, whatever they show. */
    fun forget(ids: Collection<Int>) = shown.keys.removeAll(ids.toSet())

    /**
     * Draws what has changed since the last time. Returns the moment at which time alone will change something in it,
     * or null.
     */
    suspend fun draw(): Instant? = turn.withLock {
        val manager = manager ?: return null
        // Before the phone is unlocked for the first time there is no home screen, and Android does not answer.
        if (!context.getSystemService(UserManager::class.java).isUserUnlocked) return null
        core.awaitReady()
        val placed = PROVIDERS.mapValues { (_, provider) -> manager.getAppWidgetIds(ComponentName(context, provider)).asList() }.filterValues { it.isNotEmpty() }
        shown.keys.retainAll(placed.values.flatten().toSet())
        if (placed.isEmpty()) return null

        val texts = core.localized(context)
        val words = Words(texts, ZoneId.systemDefault())
        val scenes = Scenes(words)
        val clock = Clockwork(core.now())
        val facts = facts(clock)
        val config = texts.resources.configuration
        val drawing = Drawing(WidgetViews(texts, words, WidgetTaps(context, core), core.faces::cached), listOf(config.locales[0], config.fontScale, config.densityDpi))
        placed[FamilyScene::class]?.let { ids ->
            val scene = scenes.family(facts, clock)
            ids.forEach { show(manager, it, scene, drawing) }
        }
        placed[OkScene::class]?.let { ids ->
            val scene = scenes.ok(facts, clock)
            ids.forEach { show(manager, it, scene, drawing) }
        }
        placed[SosScene::class]?.let { ids ->
            val scene = scenes.sos(facts)
            ids.forEach { show(manager, it, scene, drawing) }
        }
        clock.next
    }

    /**
     * Loads the photos that are not on the phone yet, once for each connection. True when one of them is new, so that
     * everything is drawn again.
     */
    suspend fun loadFaces(): Boolean {
        val faces = shown.values.mapNotNull { it.scene as? FamilyScene }.flatMap { it.people }.map { it.face }.filter { it.photoUrl != null }.toSet()
        val ask = faces to core.link.value.since
        if (faces.isEmpty() || ask == asked) return false
        asked = ask
        return coroutineScope { faces.map { async { isNew(it) } }.awaitAll().any { it } }
    }

    private suspend fun isNew(face: Face): Boolean {
        val before = core.faces.cached(face, 48)
        return !core.faces.load(face, 48, LOADING).sameAs(before)
    }

    private suspend fun facts(clock: Clockwork): Facts {
        val sight = discretion.look(clock.now)
        val alert = core.ports.alert
        val signedIn = core.isSignedIn
        val off = core.config.value?.off == true
        return Facts(
            signedIn = signedIn,
            off = off,
            canCall = sight.canCall,
            paused = sight.paused,
            summary = sight.summary,
            // A stopped phone does not hear when one is over. It hears it for as long as an own silent SOS has woken it.
            calls = if (sight.paused && sight.since == null && !off) emptyList() else calls.running(clock),
            connected = core.link.value.connected,
            heardAt = sight.heardAt,
            ownSos = alert?.sos?.value?.takeIf { it.kind != SosKind.Silent && !alert.quiet.value }?.let { OwnAlarm(it.id, it.stage == SosStage.Sending) },
            press = presses.last.value,
            answered = presses.answered.value,
            // Only shown while nobody would hear of an SOS.
            emergencyNumber = (if (signedIn && sight.canCall) null else alert?.emergencyNumber()) ?: EMERGENCY,
            now = clock.now,
        )
    }

    private suspend fun show(manager: AppWidgetManager, id: Int, scene: Scene, drawing: Drawing) {
        val sizes = sizes(manager, id)
        val next = Shown(scene, sizes, drawing.look)
        if (shown[id] == next) return
        val metrics = context.resources.displayMetrics
        val pixels = sizes.map { (it.width * metrics.density).toInt() to (it.height * metrics.density).toInt() }
        // Android takes six bytes for each pixel of the screen and throws when a widget has more. Each picture is there twice.
        val need = pixels.sumOf { (w, h) -> 8L * w * h }
        val room = 0.8 * 6 * metrics.widthPixels * metrics.heightPixels
        val sharpness = sqrt(room / need).coerceAtMost(1.0).toFloat()
        val views = pixels.map { (w, h) -> drawing.views.draw(scene, w, h, sharpness) }
        val all = when {
            views.size == 1 -> views.single()
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.S -> RemoteViews(sizes.zip(views).toMap())
            else -> RemoteViews(views[1], views[0])
        }
        manager.updateAppWidget(id, all)
        shown[id] = next
    }

    /** The sizes in dp: one for each way to hold the phone. Before Android 12 upright first, then lying. */
    private fun sizes(manager: AppWidgetManager, id: Int): List<SizeF> {
        val options = manager.getAppWidgetOptions(id)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            BundleCompat.getParcelableArrayList(options, AppWidgetManager.OPTION_APPWIDGET_SIZES, SizeF::class.java)
                ?.filter { it.width > 0 && it.height > 0 }?.distinct()?.takeIf { it.isNotEmpty() }?.let { return it.take(MOST_SIZES) }
        }
        fun option(key: String) = options.getInt(key).toFloat()
        val upright = SizeF(option(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH), option(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT))
        val lying = SizeF(option(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH), option(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT))
        if (minOf(upright.width, upright.height, lying.width, lying.height) > 0) return listOf(upright, lying)
        // Some home screens tell nothing. Then it gets the size it asks for.
        val density = context.resources.displayMetrics.density
        return manager.getAppWidgetInfo(id)?.let { listOf(SizeF(it.minWidth / density, it.minHeight / density)) } ?: listOf(SizeF(250f, 180f))
    }

    private companion object {
        val PROVIDERS = mapOf(FamilyScene::class to FbFamilyWidget::class.java, OkScene::class to FbOkWidget::class.java, SosScene::class to FbSosWidget::class.java)

        /** Rings in every country with a GSM network. */
        const val EMERGENCY = "112"

        /** Nobody waits for a photo; the first letter stands there until it is loaded. */
        val LOADING: Duration = Duration.ofSeconds(30)

        /** A phone that folds has four. */
        const val MOST_SIZES = 4
    }
}
