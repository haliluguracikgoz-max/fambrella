package online.fambrella.alert.own

import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.animation.DecelerateInterpolator
import android.view.animation.OvershootInterpolator
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.view.ViewCompat
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import online.fambrella.alert.R
import online.fambrella.alert.own.SosPage.Person
import online.fambrella.alert.own.SosPage.Person.State
import online.fambrella.alert.ui.FaceView
import online.fambrella.alert.ui.HoldButton
import online.fambrella.alert.ui.Look
import online.fambrella.alert.ui.Role
import online.fambrella.alert.ui.WideButton
import online.fambrella.alert.ui.baseline
import online.fambrella.alert.ui.pill
import online.fambrella.core.Face

/**
 * Something round with the family above it, see "The emergency language" in `docs/SCREENS.md`. What there is to press is
 * always on the screen: with large letters or a small screen first the space shrinks, then the disc, then the letters.
 */
@SuppressLint("ViewConstructor")
internal class SosPageView(
    context: Context,
    private val look: Look,
    /** What the state of a person is called. */
    private val told: (Person) -> String,
    private val on: Listener,
) : ViewGroup(context) {
    interface Listener : DiscView.Listener {
        fun onButton(does: SosPage.Does)
        fun onCall(phone: String)

        /** Asked for the picture of a face; may answer later. */
        fun photo(face: Face, sizePx: Int, use: (Bitmap) -> Unit)
    }

    /**
     * How much room everything takes. [still]: a line under the title, two under the disc and a second button have their
     * place also while they are not there, so that the disc and the faces stand still when they come. The finger of
     * whoever has just held the button still lies on it.
     */
    private class Fit(val disc: Float, val letters: Float, val button: Float, val still: Boolean = false)

    private val title = look.text(Role.Title, look.colors.ink)
    private val line = look.text(Role.Body, look.colors.inkSoft)
    private val note = look.text(Role.Body, look.colors.ink)
    private val disc = DiscView(context, look).also { it.listener = on }
    private val chip = PersonChip(context, look)
    private val more = MoreView(context, look)
    private val faces = LinkedHashMap<String, FaceView>()
    private val states = HashMap<String, State>()
    private var buttons = emptyList<WideButton>()
    private var page: SosPage? = null

    /** The person whose state is told in words. */
    private var chosen: String? = null
    private var scale = 1f
    private var still = true

    /** Where the middle of the disc is, and how far from it everything around it still is drawn. */
    private var centre = 0f
    private var laidIn: Any? = null
    private var glide: ValueAnimator? = null

    /** Status bar and navigation bar. */
    var insetTop = 0
    var insetBottom = 0

    init {
        setBackgroundColor(look.colors.ground)
        clipChildren = false
        ViewCompat.setAccessibilityHeading(title, true)
        ViewCompat.setAccessibilityLiveRegion(title, ViewCompat.ACCESSIBILITY_LIVE_REGION_ASSERTIVE)
        ViewCompat.setAccessibilityLiveRegion(chip, ViewCompat.ACCESSIBILITY_LIVE_REGION_POLITE)
        listOf(title, line, disc, more, note, chip).forEach(::addView)
    }

    fun show(new: SosPage) {
        val old = page
        if (new == old) return
        page = new
        title.say(new.title)
        line.say(new.line)
        note.say(new.note)
        disc.disc = new.disc
        if (new.people != old?.people) people(new.people)
        if (new.buttons != old?.buttons) buttons(new.buttons)
        choose(chosen)
        requestLayout()
    }

    /** The voice of a screen reader must not repeat what has not changed. */
    private fun TextView.say(words: String?) {
        if (text.toString() != words.orEmpty()) text = words
        visibility = if (words == null) GONE else VISIBLE
    }

    private fun people(people: List<Person>) {
        val shown = people.thatFit(MOST)
        faces.keys.filter { key -> shown.none { it.key == key } }.forEach {
            removeView(faces.remove(it))
            states.remove(it)
        }
        for (person in shown) {
            val view = faces.getOrPut(person.key) { FaceView(context, look).also { addView(it); it.setOnClickListener { choose(person.key) } } }
            if (view.face != person.face) {
                view.face = person.face
                on.photo(person.face, look.px(56f)) { view.photo = it }
            }
            // In the order of the list, also after somebody has joined or left.
            faces.remove(person.key)
            faces[person.key] = view
            dress(view, person)
        }
        more.count = people.size - shown.size
        more.visibility = if (more.count > 0) VISIBLE else GONE
    }

    private fun dress(view: FaceView, person: Person) {
        val c = look.colors
        view.contentDescription = told(person)
        val before = states.put(person.key, person.state)
        if (before == person.state) return
        view.isClickable = person.state != State.Meant
        view.strength = if (person.state in PALE) 0.5f else 1f
        view.ground = c.ground
        view.ringColor = c.ground
        when (person.state) {
            State.Seen -> view.sign(R.drawable.fb_alert_check, c.safe, c.card)
            State.Coming -> view.sign(R.drawable.fb_alert_run, c.safe, c.card)
            State.Texted -> view.sign(R.drawable.fb_alert_text, c.inkSoft, c.card)
            State.Unreached -> view.sign(R.drawable.fb_alert_no_phone, c.inkSoft, c.card)
            else -> view.sign(null)
        }
        if (before != null && before != State.Meant && ValueAnimator.areAnimatorsEnabled()) {
            // Whoever comes moves in and grows; every other news is a short nod.
            val coming = person.state == State.Coming
            view.scaleX = if (coming) 0.7f else 0.9f
            view.scaleY = view.scaleX
            view.animate().scaleX(1f).scaleY(1f).setDuration(if (coming) 400 else 200).setInterpolator(OvershootInterpolator(1.2f))
        }
    }

    private fun buttons(buttons: List<SosPage.Button>) {
        this.buttons.forEach(::removeView)
        this.buttons = buttons.map { button ->
            val style = WideButton.Style.valueOf(button.style.name)
            if (button.does == SosPage.Does.Safe) {
                HoldButton(context, look, style, button.label, look.context.getString(R.string.fb_alert_hold)) { on.onButton(button.does) }
            } else {
                WideButton(context, look, style, slim = true).apply {
                    text = button.label
                    if (button.does == SosPage.Does.Emergency) phone()
                    setOnClickListener { on.onButton(button.does) }
                }
            }
        }
        this.buttons.forEach(::addView)
    }

    /** Says in words what the face of somebody means, and offers to call them. */
    private fun choose(key: String?) {
        val person = page?.people?.firstOrNull { it.key == key && it.state != State.Meant }
        chosen = person?.key
        chip.visibility = if (person == null) GONE else VISIBLE
        note.visibility = if (person != null || page?.note == null) GONE else VISIBLE
        if (person != null) {
            chip.show(told(person), person.phone)
            chip.setOnClickListener { person.phone?.let(on::onCall) }
        }
        requestLayout()
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val width = MeasureSpec.getSize(widthMeasureSpec)
        val height = MeasureSpec.getSize(heightMeasureSpec)
        // The disc of an SOS that is over is only a picture, so there it gives way to the buttons.
        val fits = if (page?.disc == SosPage.Disc.Done) FITS + PICTURE else FITS
        for (fit in fits) if (measure(fit, width, height)) break
        setMeasuredDimension(width, height)
    }

    /** Measures everything for this [fit] and says whether there is room for it. */
    private fun measure(fit: Fit, width: Int, height: Int): Boolean {
        val any = MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
        val room = min(width - look.px(40f), look.px(440f))
        fun set(view: TextView, role: Role, most: Int) {
            look.dress(view, role, fit.letters)
            look.fitWords(view, most)
            view.measure(MeasureSpec.makeMeasureSpec(most, MeasureSpec.AT_MOST), any)
        }
        set(title, Role.Title, room)
        set(line, Role.Body, room)
        set(note, Role.Body, min(room, look.px(280f)))
        chip.fit(fit.letters, room)
        chip.measure(MeasureSpec.makeMeasureSpec(room, MeasureSpec.AT_MOST), any)
        // Narrower than the arc is wide: a very small phone.
        scale = min(fit.disc, (width - look.px(8f)) / look.dp(2 * (RADIUS + FACE / 2)))
        still = fit.still
        disc.scale = scale
        disc.measure(any, any)
        faces.forEach { (key, view) ->
            val coming = page?.people?.firstOrNull { it.key == key }?.state == State.Coming
            view.size = look.dp((if (coming) nearFace() else FACE) * scale)
            view.ringWidth = if (coming) look.dp(4f * scale) else 0f
            view.measure(any, any)
        }
        more.size = look.dp(FACE * scale)
        more.measure(any, any)
        buttons.forEach {
            it.fit(fit.button)
            look.dress(it, Role.Label, max(fit.letters, 0.75f))
            look.fitWords(it, room)
            it.measure(MeasureSpec.makeMeasureSpec(room, MeasureSpec.EXACTLY), any)
        }
        return top() + words() + look.px(8f) + above() + disc.radius + below() + look.px(16f) + kept() <= height
    }

    /** Whoever comes is larger, as far as the neighbours leave room for it. */
    private fun nearFace(): Float = if (circles() > 7) 46f else 56f

    private fun circles(): Int = faces.size + if (more.visibility == GONE) 0 else 1

    private fun top(): Int = insetTop + look.px(28f)

    /** Title and line. */
    private fun words(): Int {
        val under = max(if (line.visibility == GONE) 0 else line.measuredHeight, if (still) line.lineHeight else 0)
        return title.measuredHeight + if (under == 0) 0 else under + look.px(4f)
    }

    /** From the centre of the disc to the upper edge of the highest face. */
    private fun above(): Float = if (faces.isEmpty()) disc.measuredHeight / 2f else look.dp((RADIUS + FACE / 2) * scale)

    /** What stands under the disc. */
    private fun below(): Int {
        val said = when {
            chip.visibility != GONE -> chip.measuredHeight + look.px(20f)
            note.visibility != GONE -> note.measuredHeight + look.px(28f * scale)
            else -> 0
        }
        return max(said, if (still) 2 * note.lineHeight + look.px(28f * scale) else 0)
    }

    /** From the first button to the lower edge. */
    private fun foot(): Int = buttons.sumOf { it.measuredHeight + look.px(12f) } - look.px(12f) + max(look.px(36f), insetBottom + look.px(12f))

    /** What the picture leaves free for buttons. */
    private fun kept(): Int = foot() + if (still && buttons.size == 1) buttons[0].measuredHeight + look.px(12f) else 0

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        val width = r - l
        val height = b - t
        fun put(view: View, x: Float, y: Float) {
            val left = (x - view.measuredWidth / 2f).toInt()
            val top = y.toInt()
            view.layout(left, top, left + view.measuredWidth, top + view.measuredHeight)
        }

        val middle = width / 2f
        put(title, middle, top().toFloat())
        put(line, middle, (top() + title.measuredHeight + look.px(4f)).toFloat())

        var y = height - foot()
        buttons.forEach {
            put(it, middle, y.toFloat())
            y += it.measuredHeight + look.px(12f)
        }

        // Five parts of what is free above the picture and three below it, for the thumb.
        val from = top() + words()
        val free = height - kept() - from - 2 * disc.radius - below()
        val before = centre
        centre = max(from + free * 5 / 8 + disc.radius, from + look.px(8f) + above())
        put(disc, middle, centre - disc.measuredHeight / 2f)
        val under = centre + disc.radius
        put(note, middle, under + look.px(28f * scale))
        put(chip, middle, under + look.px(20f))
        arc(middle, centre) { view, x, top -> put(view, x, top) }

        // A third button moves the picture up once. On a page that has just opened or was turned nothing glides.
        val room = listOf(width, height, insetTop, insetBottom)
        if (room == laidIn && before != centre) glide(before - centre)
        laidIn = room
    }

    /** Lets the picture come to its new place from [by] pixels away. */
    private fun glide(by: Float) {
        val from = by + disc.translationY
        glide?.cancel()
        if (!ValueAnimator.areAnimatorsEnabled()) return moved(0f)
        glide = ValueAnimator.ofFloat(from, 0f).apply {
            duration = 200
            interpolator = DecelerateInterpolator()
            addUpdateListener { moved(it.animatedValue as Float) }
            start()
        }
        moved(from)
    }

    private fun moved(by: Float) = (faces.values + listOf(disc, more, note, chip)).forEach { it.translationY = by }

    /** Places the faces above the disc, from the side where reading begins. */
    private fun arc(middle: Float, centre: Float, put: (View, Float, Float) -> Unit) {
        val views = faces.values.toList<View>() + listOfNotNull(more.takeIf { it.visibility != GONE })
        val step = min(30f, 132f / max(1, views.size - 1))
        val side = if (layoutDirection == LAYOUT_DIRECTION_RTL) -1 else 1
        views.forEachIndexed { i, view ->
            val angle = side * (i - (views.size - 1) / 2f) * step * PI.toFloat() / 180
            val near = view is FaceView && view.ringWidth > 0
            // Closer to the disc by as much as it is larger.
            val r = look.dp((if (near) RADIUS + FACE - nearFace() else RADIUS) * scale)
            put(view, middle + r * sin(angle), centre - r * cos(angle) - view.measuredHeight / 2f)
            // The sign of an answer is never behind a neighbour, and whoever comes stands in front of the disc.
            view.translationZ = when {
                near -> 1f
                view is FaceView && view.signed -> 2f
                else -> 0f
            }
        }
    }

    private companion object {
        const val RADIUS = 150f
        const val FACE = 40f

        /** So many faces fit above the disc. */
        const val MOST = 9
        val PALE = setOf(State.Sending, State.Texted, State.Unreached)
        val FITS = listOf(Fit(1f, 1f, 56f, still = true), Fit(1f, 1f, 56f), Fit(0.85f, 1f, 56f), Fit(0.7f, 0.9f, 56f), Fit(0.6f, 0.75f, 52f), Fit(0.5f, 0.6f, 48f), Fit(0.38f, 0.5f, 48f))
        val PICTURE = Fit(0.2f, 0.5f, 48f)
    }
}

/** "+3": more people than there is room for. */
@SuppressLint("ViewConstructor")
private class MoreView(context: Context, private val look: Look) : View(context) {
    private val fill = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = look.colors.others }
    var size = 0f
    var count = 0
        set(value) {
            field = value
            contentDescription = "+$value"
            invalidate()
        }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) = setMeasuredDimension(size.toInt(), size.toInt())

    override fun onDraw(canvas: Canvas) {
        canvas.drawCircle(width / 2f, height / 2f, size / 2, fill)
        val paint = look.paint(600, size * 0.375f, look.colors.ink)
        canvas.drawText("+$count", width / 2f, paint.baseline(height / 2f), paint)
    }
}

/** "Mehmet: Gördü", and a telephone when there is a number. */
@SuppressLint("ViewConstructor")
private class PersonChip(context: Context, private val look: Look) : LinearLayout(context) {
    private val words = look.text(Role.Label, look.colors.ink)
    private val phone = ImageView(context)

    init {
        val c = look.colors
        gravity = Gravity.CENTER_VERTICAL
        minimumHeight = look.px(56f)
        background = look.pill(24f)
        phone.setImageDrawable(context.getDrawable(R.drawable.fb_alert_phone)?.mutate()?.apply { setTint(c.ink) })
        phone.importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO
        words.maxLines = 2
        addView(words, LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f))
        addView(phone, LayoutParams(look.px(24f), look.px(24f)).apply { marginStart = look.px(12f) })
        setPaddingRelative(look.px(20f), look.px(12f), look.px(16f), look.px(12f))
    }

    fun show(text: String, number: String?) {
        words.text = text
        phone.visibility = if (number == null) GONE else VISIBLE
        isClickable = number != null
        contentDescription = if (number == null) text else "$text, ${look.context.getString(R.string.fb_alert_call)}"
    }

    fun fit(letters: Float, width: Int) {
        look.dress(words, Role.Label, letters)
        look.fitWords(words, width - paddingStart - paddingEnd - if (phone.visibility == GONE) 0 else look.px(36f))
    }

    override fun getAccessibilityClassName(): CharSequence = if (isClickable) Button::class.java.name else super.getAccessibilityClassName()
}
