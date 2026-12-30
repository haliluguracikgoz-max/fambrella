package online.fambrella.widget

import android.app.PendingIntent
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import android.widget.RemoteViews
import kotlin.math.roundToInt
import online.fambrella.core.Face

/**
 * Builds the widgets out of pictures and Android's own views. The umbrella with faces and words is one picture for each
 * theme, and above it lie areas that can be tapped. The buttons are real ones. [context] is in the language of the app.
 */
internal class WidgetViews(
    private val context: Context,
    private val words: Words,
    private val taps: Taps,
    private val face: suspend (Face, Int) -> Bitmap,
) {
    private val rtl = context.resources.configuration.layoutDirection == View.LAYOUT_DIRECTION_RTL
    private val type = Type(context, rtl)
    private val dpi = context.resources.displayMetrics.densityDpi
    private val day = Palette(context, dark = false)
    private val night = Palette(context, dark = true)
    private val corner = context.resources.getDimension(R.dimen.fb_widget_corner)

    /** A widget of this size in pixels. With a [sharpness] below 1 its pictures have fewer pixels than the screen. */
    suspend fun draw(scene: Scene, width: Int, height: Int, sharpness: Float = 1f): RemoteViews = when (scene) {
        is FamilyScene -> family(scene, width, height, sharpness)
        is OkScene -> ok(scene, width, height, sharpness)
        is SosScene -> sos(scene, width, height, sharpness)
    }

    private suspend fun family(scene: FamilyScene, width: Int, height: Int, sharpness: Float): RemoteViews {
        val plan = FamilyPlan.of(scene, width, height, corner, type, words)
        val root = views(if (plan.below) R.layout.fb_widget_family else R.layout.fb_widget_family_low)
        root.setInt(android.R.id.background, "setLayoutDirection", if (rtl) View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR)
        // Where only the buttons have room, whoever listens still hears who asks.
        val asker = scene.people.firstOrNull { it.calls && plan.canopy == null }
        root.setContentDescription(android.R.id.background, asker?.spoken ?: scene.across?.let(::spoken) ?: words.text(R.string.fb_widget_family))
        taps.open(scene.across?.link ?: scene.home)?.let { root.setOnClickPendingIntent(android.R.id.background, it) }
        if (plan.canopy == null) root.setViewVisibility(R.id.fb_canopy, View.GONE) else {
            val picture = CanopyPicture(plan.canopy, type)
            val faces = plan.canopy.places.mapNotNull { it.person }.associate { it.id to face(it.face, plan.canopy.face.roundToInt()) }
            fun picture(palette: Palette) = drawn(plan.canopy.width, plan.canopy.height, sharpness) { canvas -> picture.draw(canvas, palette) { faces.getValue(it.id) } }
            root.setImageViewBitmap(R.id.fb_picture_day, picture(day))
            root.setImageViewBitmap(R.id.fb_picture_night, picture(night))
            people(root, plan.canopy, scene.home)
        }
        root.removeAllViews(R.id.fb_lower)
        if (plan.bar.buttons.isNotEmpty()) {
            root.addView(R.id.fb_lower, bar(plan.bar, scene.lower, sharpness))
            when {
                plan.canopy == null -> Unit
                plan.below -> root.setViewPadding(R.id.fb_lower, 0, plan.gap, 0, 0)
                rtl -> root.setViewPadding(R.id.fb_lower, 0, 0, plan.gap, 0)
                else -> root.setViewPadding(R.id.fb_lower, plan.gap, 0, 0, 0)
            }
        }
        return root
    }

    private fun spoken(across: Across): String = across.words.texts.first().let { said ->
        across.more?.let { words.text(R.string.fb_widget_spoken_and, said, it.texts.first()) } ?: said
    }

    /** The whole place can be tapped, not only the button in it. */
    private fun sos(scene: SosScene, width: Int, height: Int, sharpness: Float): RemoteViews {
        // The hold screen opens the dialler by itself when nobody is signed in, on a locked phone the one for emergencies.
        val tap = (scene as? SosScene.Running)?.link?.let(taps::open) ?: taps.sos()
        return small(Disc(width, height, type), scene.spoken, tap, sharpness) { canvas, palette -> sos(canvas, scene, palette) }
    }

    private fun ok(scene: OkScene, width: Int, height: Int, sharpness: Float): RemoteViews {
        val tap = when {
            scene.question != null -> taps.answer(scene.question.question, help = false)
            scene.face.mood == OkFace.Mood.SignIn -> taps.open(null)
            scene.face.mood == OkFace.Mood.Off -> taps.open(Scenes.LICENCE)
            scene.face.mood == OkFace.Mood.Busy || scene.face.mood == OkFace.Mood.Done -> null
            else -> taps.ok()
        }
        val spoken = if (scene.question == null) scene.face.spoken else words.text(R.string.fb_widget_spoken_and, scene.question.asks, scene.face.spoken)
        return small(Disc(width, height, type), spoken, tap, sharpness) { canvas, palette -> ok(canvas, scene, palette) }
    }

    private fun small(disc: Disc, spoken: String, tap: PendingIntent?, sharpness: Float, draw: Disc.(Canvas, Palette) -> Unit): RemoteViews = views(R.layout.fb_widget_small).apply {
        setImageViewBitmap(R.id.fb_picture_day, drawn(disc.size, disc.size, sharpness) { disc.draw(it, day) })
        setImageViewBitmap(R.id.fb_picture_night, drawn(disc.size, disc.size, sharpness) { disc.draw(it, night) })
        setViewPadding(R.id.fb_touch, disc.size, disc.size, 0, 0)
        setContentDescription(android.R.id.background, spoken)
        if (tap != null) setOnClickPendingIntent(android.R.id.background, tap)
    }

    /** The unseen areas over the panels. Where a sentence for everybody leads somewhere, it can be tapped itself. */
    private fun people(root: RemoteViews, canopy: Canopy, home: String) {
        root.removeAllViews(R.id.fb_people)
        val until = canopy.across?.takeIf { it.across.link != null }?.top?.toInt() ?: canopy.height
        var from = 0
        for ((r, edge) in canopy.edges.withIndex()) {
            val end = if (r == canopy.edges.lastIndex) until else edge.toInt()
            val row = views(R.layout.fb_widget_row)
            row.removeAllViews(R.id.fb_row)
            // Empty rings are nobody, so there is nothing to say about them. The tap goes to what lies below.
            if (canopy.places.none { it.person != null } && canopy.more == 0) continue
            for (column in 0 until canopy.columns) {
                val place = canopy.places.firstOrNull { it.row == r && it.column == column }
                row.addView(R.id.fb_row, views(R.layout.fb_widget_area).apply {
                    setViewPadding(R.id.fb_touch, 0, end - from, 0, 0)
                    if (place != null) {
                        setContentDescription(R.id.fb_touch, place.person?.spoken ?: words.count(R.plurals.fb_widget_spoken_others, canopy.more))
                        taps.open(place.person?.link ?: home)?.let { setOnClickPendingIntent(R.id.fb_touch, it) }
                    }
                })
            }
            root.addView(R.id.fb_people, row)
            from = end
        }
    }

    private fun bar(bar: Bar, lower: Lower, sharpness: Float): RemoteViews {
        val all = views(if (bar.stacked) R.layout.fb_widget_column else R.layout.fb_widget_row)
        all.removeAllViews(R.id.fb_row)
        for ((i, button) in bar.buttons.withIndex()) {
            if (i > 0) all.addView(R.id.fb_row, views(R.layout.fb_widget_gap))
            val tap = when (button.does) {
                Button.Does.LetIn -> taps.open((lower as Lower.Closed).link)
                Button.Does.Ok -> taps.ok()
                Button.Does.AnswerOk -> taps.answer((lower as Lower.Asked).question, help = false)
                Button.Does.AnswerHelp -> taps.answer((lower as Lower.Asked).question, help = true)
                Button.Does.Sos -> taps.sos()
                Button.Does.OpenSos -> (lower as Lower.OwnSos).link?.let(taps::open) ?: taps.sos()
                Button.Does.Nothing -> null
            }
            all.addView(R.id.fb_row, views(R.layout.fb_widget_button).apply {
                val side = (button.width - button.inner) / 2
                setInt(R.id.fb_touch, "setBackgroundResource", button.look.ground)
                setViewPadding(R.id.fb_touch, side, 0, button.width - button.inner - side, 0)
                setImageViewBitmap(R.id.fb_day, drawn(button.inner, button.height, sharpness) { button.draw(it, button.look.ink(day)) })
                setImageViewBitmap(R.id.fb_night, drawn(button.inner, button.height, sharpness) { button.draw(it, button.look.ink(night)) })
                setContentDescription(R.id.fb_touch, button.spoken)
                if (tap != null) setOnClickPendingIntent(R.id.fb_touch, tap)
            })
        }
        return all
    }

    private fun views(layout: Int) = RemoteViews(context.packageName, layout)

    /** A new picture that a launcher shows in this size, and with full sharpness pixel for pixel. */
    private fun drawn(width: Int, height: Int, sharpness: Float, draw: (Canvas) -> Unit): Bitmap =
        Bitmap.createBitmap((width * sharpness).toInt().coerceAtLeast(1), (height * sharpness).toInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888).also {
            it.density = (dpi * sharpness).toInt()
            draw(Canvas(it).apply { scale(it.width / width.toFloat().coerceAtLeast(1f), it.height / height.toFloat().coerceAtLeast(1f)) })
        }
}

internal val OkFace.Mood.icon: Int
    get() = when (this) {
        OkFace.Mood.SignIn -> R.drawable.fb_widget_ic_sign_in
        OkFace.Mood.Off -> R.drawable.fb_widget_ic_umbrella
        OkFace.Mood.Idle, OkFace.Mood.Done -> R.drawable.fb_widget_ic_ok
        OkFace.Mood.Waiting -> R.drawable.fb_widget_ic_waiting
        OkFace.Mood.Failed -> R.drawable.fb_widget_ic_failed
        OkFace.Mood.Busy -> R.drawable.fb_widget_ic_sending
    }
