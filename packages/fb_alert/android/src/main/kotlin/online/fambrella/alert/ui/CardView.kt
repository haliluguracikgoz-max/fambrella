package online.fambrella.alert.ui

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.animation.LinearInterpolator
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import kotlin.math.PI
import kotlin.math.asin
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt
import online.fambrella.alert.card.Card
import online.fambrella.alert.card.Press
import online.fambrella.core.Face

/**
 * One panel of the umbrella as wide as the phone, and the answers under it. See "The emergency language" in
 * `docs/SCREENS.md`. What there is to press is always on the screen: with large letters or a small screen the panel
 * grows first, then the face shrinks, then the letters.
 */
internal class CardView(context: Context, private val look: Look) : ViewGroup(context) {
    /** Something in the panel, with the space above it. */
    private class Item(val view: View, val gap: Float, val fit: (Fit) -> Unit = {})

    /** How much room everything takes. */
    private class Fit(val head: Float, val letters: Float, val button: Float)

    private val panel = Paint(Paint.ANTI_ALIAS_FLAG)
    private val path = Path()
    private val circle = RectF()
    private var items = emptyList<Item>()
    private var answers = emptyList<WideButton>()
    private var line: TextView? = null
    private var behind: View? = null
    private var sos: View? = null
    private var card: Card? = null
    private var crown = 0f
    private var breath = 0f
    private val breathing = ValueAnimator.ofFloat(0f, (2 * PI).toFloat()).apply {
        duration = 2600
        repeatCount = ValueAnimator.INFINITE
        interpolator = LinearInterpolator()
        addUpdateListener { breath = sin(it.animatedValue as Float); invalidate() }
    }

    /** Status bar and navigation bar. */
    var insetTop = 0
    var insetBottom = 0

    init {
        setWillNotDraw(false)
        clipChildren = false
    }

    /** Shows a card. [photos] is asked for the picture of a face and may answer later. */
    fun show(card: Card, photos: (Face, Int, (Bitmap) -> Unit) -> Unit, press: (Press) -> Unit) {
        val old = this.card
        if (card == old) return
        this.card = card
        // Minutes pass and other alerts arrive. Because of that nobody must lose the button under the finger, and no
        // screen reader its place.
        val same = old != null && old.copy(line = card.line, behind = card.behind) == card && (line == null) == (card.line == null)
        if (same) line?.text = card.line else build(card, photos, press)
        if (!same || old?.behind != card.behind) {
            behind?.let(::removeView)
            behind = card.behind?.let { waiting -> behind(waiting, photos) { press(Press.Pick(waiting.key)) } }?.also { addView(it, items.size) }
        }
        requestLayout()
        invalidate()
    }

    private fun build(card: Card, photos: (Face, Int, (Bitmap) -> Unit) -> Unit, press: (Press) -> Unit) {
        removeAllViews()
        val c = look.colors
        val on = if (card.danger) c.onSos else c.onSun
        panel.color = if (card.danger) c.sos else c.sun
        items = if (card.head is Card.Head.Clock) clock(card, card.head, on, photos) else plain(card, on, photos)
        items.forEach { addView(it.view) }
        answers = card.buttons.map { button ->
            WideButton(context, look, WideButton.Style.valueOf(button.style.name)).apply {
                text = button.label
                if (button.phone) phone()
                setOnClickListener { press(button.press) }
            }
        }
        answers.forEach(::addView)
        sos = if (!card.ownSos) null else SosRing(context, look, on).also { ring ->
            ring.setOnClickListener { press(Press.OwnSos) }
            addView(ring)
            // A screen reader says first what has happened and what one can answer.
            (answers.lastOrNull() ?: items.last().view).let { last ->
                if (last.id == NO_ID) last.id = generateViewId()
                ring.accessibilityTraversalAfter = last.id
            }
        }
    }

    private fun plain(card: Card, on: Int, photos: (Face, Int, (Bitmap) -> Unit) -> Unit): List<Item> {
        val head = when (val head = card.head) {
            is Card.Head.Person -> face(head.face, on, photos).let { view -> Item(view, 0f) { view.fit(it.head * 112) } }
            is Card.Head.Ring -> CountRing(context, look, on).let { view ->
                view.count(head.endMs, head.lengthMs)
                Item(view, 0f) { view.scale = max(it.head, 0.6f) }
            }
            else -> MarkView(context, look, on).let { view -> Item(view, 0f) { view.size = look.dp(it.head * 112) } }
        }
        val title = look.text(Role.Display, on, card.title)
        line = card.line?.let { look.text(Role.Sentence, on, it) }
        return listOfNotNull(
            head,
            Item(title, 24f) { look.dress(title, Role.Display, it.letters) },
            line?.let { view -> Item(view, if (card.head is Card.Head.Ring) 4f else 8f) { look.dress(view, Role.Sentence, max(it.letters, 0.85f)) } },
        )
    }

    /** The time that is left is the largest thing, and what happens then stands under it. */
    private fun clock(card: Card, head: Card.Head.Clock, on: Int, photos: (Face, Int, (Bitmap) -> Unit) -> Unit): List<Item> {
        val title = look.text(Role.Sentence, on, card.title)
        val clock = look.clock(on, head.endMs)
        line = card.line?.let { look.text(Role.Heading, on, it) }
        val people = card.people.takeIf { it.isNotEmpty() }?.map { face(it, on, photos) }
        return listOfNotNull(
            Item(title, 0f) { look.dress(title, Role.Sentence) },
            Item(clock, 0f) { look.dress(clock, Role.Clock, max(it.letters, 0.7f)) },
            line?.let { view -> Item(view, 4f) { look.dress(view, Role.Heading) } },
            people?.let { faces -> Item(FaceRow(context, look, faces), 20f) { fit -> faces.forEach { it.fit(fit.head * 56) } } },
        )
    }

    private fun face(face: Face, on: Int, photos: (Face, Int, (Bitmap) -> Unit) -> Unit) = FaceView(context, look).apply {
        ringWidth = look.dp(4f)
        ringColor = on
        this.face = face
        importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
        photos(face, look.px(112f)) { photo = it }
    }

    private fun FaceView.fit(size: Float) {
        this.size = look.dp(size)
        visibility = if (size < 40) GONE else VISIBLE
    }

    private fun behind(waiting: Card.Behind, photos: (Face, Int, (Bitmap) -> Unit) -> Unit, pick: () -> Unit): View =
        BehindView(context, look, waiting).apply {
            waiting.face?.let { photos(it, look.px(24f)) { photo -> show(photo) } }
            setOnClickListener { pick() }
        }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val width = MeasureSpec.getSize(widthMeasureSpec)
        val height = MeasureSpec.getSize(heightMeasureSpec)
        // On a very small screen the alert that waits has no room. It comes up when this one is answered.
        if (behind == null || FITS.take(4).none { measure(it, width, height, behind) }) FITS.any { measure(it, width, height, null) }
        setMeasuredDimension(width, height)
    }

    /** Measures everything for this [fit] and says whether nothing overlaps, also not the alert that is [waiting]. */
    private fun measure(fit: Fit, width: Int, height: Int, waiting: View?): Boolean {
        val room = min(width - look.px(40f), look.px(440f))
        val any = MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
        answers.forEach {
            it.fit(fit.button)
            look.fitWords(it, room)
            it.measure(MeasureSpec.makeMeasureSpec(room, MeasureSpec.EXACTLY), any)
        }
        items.forEach {
            it.fit(fit)
            (it.view as? TextView)?.let { text -> look.fitWords(text, room - look.px(16f)) }
            it.view.measure(MeasureSpec.makeMeasureSpec(room - look.px(16f), MeasureSpec.AT_MOST), any)
        }
        waiting?.measure(MeasureSpec.makeMeasureSpec(room, MeasureSpec.AT_MOST), any)
        MeasureSpec.makeMeasureSpec(look.px(SosRing.SIZE), MeasureSpec.EXACTLY).let { sos?.measure(it, it) }

        val foot = answers.sumOf { it.measuredHeight + look.px(12f) } - look.px(12f) + bottom()
        val wanted = top(width) + content() + look.dp(20f)
        val under = waiting?.let { under(it, width) + it.measuredHeight + look.dp(16f) } ?: 0f
        val most = height - foot - max(look.dp(TIPS + 8f), under)
        crown = (height * if (answers.size > 1) 0.55f else 0.65f).coerceAtLeast(wanted).coerceAtMost(max(most, 0f))
        return wanted <= crown
    }

    /** How far below the crown of the arch another alert stands: the wider it is, the lower, so that it is not on the arch. */
    private fun under(view: View, width: Int): Float {
        val radius = radius(width.toFloat(), look.dp(TIPS))
        val half = view.measuredWidth / 2f
        return max(look.dp(24f), radius - sqrt(radius * radius - half * half) + look.dp(10f))
    }

    /** Of a circle whose arc is [width] wide and [depth] high. */
    private fun radius(width: Float, depth: Float): Float = (width * width / 4 + depth * depth) / (2 * depth)

    private fun top(width: Int): Int {
        val top = max(look.px(40f), insetTop + look.px(12f))
        // A face has room beside the way to the own SOS, a wide title begins below it.
        val first = shown().firstOrNull()?.view ?: return top
        val besides = width / 2f - look.px(SIDE + SosRing.SIZE + 8f)
        return if (sos == null || first.measuredWidth / 2f <= besides) top else max(top, insetTop + look.px(ABOVE + SosRing.SIZE + 8f))
    }

    private fun bottom(): Int = max(look.px(36f), insetBottom + look.px(12f))

    private fun content(): Int = shown().sumOf { it.view.measuredHeight + look.px(it.gap) } - (shown().firstOrNull()?.let { look.px(it.gap) } ?: 0)

    private fun shown() = items.filter { it.view.visibility != GONE }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        val width = r - l
        val height = b - t
        fun put(view: View, top: Int) {
            val left = (width - view.measuredWidth) / 2
            view.layout(left, top, left + view.measuredWidth, top + view.measuredHeight)
        }

        var y = top(width).let { it + (crown.toInt() - it - content()) / 2 }
        shown().forEachIndexed { i, item ->
            if (i > 0) y += look.px(item.gap)
            put(item.view, y)
            y += item.view.measuredHeight
        }

        var bottom = height - bottom()
        for (view in answers.asReversed()) {
            put(view, bottom - view.measuredHeight)
            bottom -= view.measuredHeight + look.px(12f)
        }
        sos?.let { view ->
            val left = if (layoutDirection == LAYOUT_DIRECTION_RTL) look.px(SIDE) else width - look.px(SIDE) - view.measuredWidth
            val top = insetTop + look.px(ABOVE)
            view.layout(left, top, left + view.measuredWidth, top + view.measuredHeight)
        }
        behind?.let { view ->
            val top = (crown + under(view, width)).toInt()
            put(view, top)
            view.visibility = if (top + view.measuredHeight <= bottom) VISIBLE else INVISIBLE
        }
    }

    override fun onDraw(canvas: Canvas) {
        canvas.drawColor(look.colors.ground)
        val w = width.toFloat()
        val tips = crown + look.dp(TIPS)
        val top = crown + look.dp(3f) * breath
        val radius = radius(w, tips - top)
        val angle = Math.toDegrees(asin((w / 2 / radius).toDouble())).toFloat()
        circle.set(w / 2 - radius, top, w / 2 + radius, top + 2 * radius)
        path.rewind()
        path.moveTo(0f, 0f)
        path.lineTo(w, 0f)
        path.lineTo(w, tips)
        path.arcTo(circle, 270 + angle, -2 * angle)
        path.close()
        canvas.drawPath(path, panel)
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        // Slower than once in two seconds, and still where the person does not want motion.
        if (ValueAnimator.areAnimatorsEnabled()) breathing.start()
    }

    override fun onDetachedFromWindow() {
        breathing.cancel()
        super.onDetachedFromWindow()
    }

    private companion object {
        /** How deep the arch is. */
        const val TIPS = 44f

        /** Where the way to the own SOS stands, as in the bar of a page: from the side, and from the status bar. */
        const val SIDE = 16f
        const val ABOVE = 4f
        val FITS = listOf(Fit(1f, 1f, 72f), Fit(0.8f, 1f, 72f), Fit(0.6f, 0.9f, 64f), Fit(0f, 0.85f, 60f), Fit(0f, 0.7f, 56f), Fit(0f, 0.55f, 48f))
    }
}

/** Faces next to each other. */
private class FaceRow(context: Context, private val look: Look, faces: List<FaceView>) : ViewGroup(context) {
    init {
        faces.forEach(::addView)
    }

    private fun shown() = (0 until childCount).map(::getChildAt).filter { it.visibility != GONE }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val any = MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
        shown().forEach { it.measure(any, any) }
        val width = shown().sumOf { it.measuredWidth } + look.px(8f) * max(shown().size - 1, 0)
        setMeasuredDimension(width, shown().maxOfOrNull { it.measuredHeight } ?: 0)
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        val rtl = layoutDirection == LAYOUT_DIRECTION_RTL
        var x = 0
        for (view in if (rtl) shown().reversed() else shown()) {
            view.layout(x, 0, x + view.measuredWidth, view.measuredHeight)
            x += view.measuredWidth + look.px(8f)
        }
    }
}

/** Another alert that waits, small under the arch. */
private class BehindView(context: Context, look: Look, waiting: Card.Behind) : LinearLayout(context) {
    private val face = waiting.face?.let { FaceView(context, look).apply { size = look.dp(24f); face = it } }

    init {
        val c = look.colors
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = look.px(48f)
        background = look.pill(20f)
        // After the background, which brings a padding of its own.
        setPaddingRelative(look.px(12f), look.px(12f), look.px(16f), look.px(12f))
        face?.let { addView(it) }
        val text = look.text(Role.Label, c.ink, if (waiting.more > 0) "${waiting.text}\u00A0+${waiting.more}" else waiting.text)
        addView(text, LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT).apply { marginStart = look.px(10f) })
        isClickable = true
        isFocusable = true
        contentDescription = text.text
    }

    fun show(photo: Bitmap) {
        face?.photo = photo
    }

    override fun getAccessibilityClassName(): CharSequence = Button::class.java.name
}
