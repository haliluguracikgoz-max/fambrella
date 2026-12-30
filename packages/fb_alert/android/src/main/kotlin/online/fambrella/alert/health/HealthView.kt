package online.fambrella.alert.health

import android.annotation.SuppressLint
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Space
import android.widget.TextView
import androidx.core.view.ViewCompat
import kotlin.math.max
import online.fambrella.alert.R
import online.fambrella.alert.ui.Look
import online.fambrella.alert.ui.Palette
import online.fambrella.alert.ui.Role
import online.fambrella.alert.ui.alpha
import online.fambrella.alert.ui.isolated
import online.fambrella.alert.ui.runsLeft
import online.fambrella.alert.ui.words
import online.fambrella.core.HealthCard

/**
 * The card of `outside/health-card` in `docs/SCREENS.md`: the same night blue with white in every theme. It does not blind
 * at night and has the highest contrast by day. If it is more than a page the facts scroll and the buttons stay.
 */
@SuppressLint("ViewConstructor")
internal class HealthView(context: Context, private val look: Look, private val on: Listener) : LinearLayout(context) {
    interface Listener {
        /** Whether a touch calls at once. Then it takes two of them: this card opens in a pocket, too. */
        val callsAtOnce: Boolean
        fun onCall(phone: String)
        fun onEmergency()
    }

    private val facts = LinearLayout(context).apply { orientation = VERTICAL }
    private val scroll = ScrollView(context).apply {
        isFillViewport = true
        isVerticalScrollBarEnabled = false
        // Where there is more, it fades.
        isVerticalFadingEdgeEnabled = true
        setFadingEdgeLength(look.px(32f))
        addView(facts, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT))
    }
    private val calls = LinearLayout(context).apply { orientation = VERTICAL }
    private val head = HealthHead(context, look)
    private var page: HealthPage? = null

    /** Status bar and navigation bar. */
    var insetTop = 0
    var insetBottom = 0

    /** The photo of the person, if there is one. Never a letter: an "A" beside "A Rh+" reads like a blood group. */
    var photo: Bitmap?
        get() = head.photo
        set(value) { head.photo = value }

    init {
        orientation = VERTICAL
        setBackgroundColor(GROUND)
        addView(scroll, LayoutParams(LayoutParams.MATCH_PARENT, 0, 1f))
        addView(calls, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT))
    }

    fun show(new: HealthPage) {
        if (new == page) return
        page = new
        head.show(new)
        facts.removeAllViews()
        facts.addView(head)
        new.facts.forEach { fact ->
            facts.addView(line(Role.Body, SOFT, look.context.getString(fact.label)), below(20f))
            facts.addView(ValueView(context, look, if (fact.large) Role.Display else Role.Heading).also { it.text = listed(fact.value) })
        }
        facts.addView(Space(context), LayoutParams(0, look.px(20f), 1f))
        new.note?.let { facts.addView(line(Role.Note, Color.WHITE, it), LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT)) }

        calls.removeAllViews()
        new.contacts.forEach { contact -> calls.addView(ContactButton(context, look, contact, on), below(if (calls.childCount == 0) 0f else 12f)) }
        calls.addView(emergency(new.emergency), below(if (calls.childCount == 0) 0f else 12f))
    }

    private fun below(space: Float) = LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply { topMargin = look.px(space) }

    /**
     * With the comma of the letters it is written in, not of the language around it. What belongs together stays in one
     * line, or "Arı sokması" would be read as two things.
     */
    private fun listed(values: List<String>): String =
        values.joinToString(if (values.any(::runsLeft)) "، " else ", ") { if (it.length <= 20) it.replace(' ', '\u00A0') else it }

    private fun line(role: Role, color: Int, words: String): TextView = look.text(role, color, words).atStart()

    private fun emergency(number: String) = CallButton(context, look, SOS, stroke = false).apply {
        val words = look.context.resources.words(R.string.fb_alert_emergency_call, number)
        gravity = Gravity.CENTER
        addView(label, LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT).apply { marginStart = look.px(10f) })
        label.text = words
        contentDescription = words
        setOnClickListener { on.onEmergency() }
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val side = max(look.px(20f), (MeasureSpec.getSize(widthMeasureSpec) - look.px(560f)) / 2)
        facts.setPadding(side, insetTop + look.px(24f), side, 0)
        calls.setPadding(side, look.px(24f), side, max(look.px(36f), insetBottom + look.px(12f)))
        // On a small screen the facts need the room more.
        val low = MeasureSpec.getSize(heightMeasureSpec) < look.px(600f)
        for (i in 0 until calls.childCount) (calls.getChildAt(i) as CallButton).minimumHeight = look.px(if (low) 56f else 72f)
        val room = MeasureSpec.getSize(widthMeasureSpec) - 2 * side
        for (i in 0 until facts.childCount) (facts.getChildAt(i) as? TextView)?.let { look.fitWords(it, room) }
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
    }

    companion object {
        const val GROUND = 0xFF0B1220.toInt()
        const val SOFT = 0xFFA3ADC4.toInt()
        private const val SOS = 0xFFD4213A.toInt()
    }
}

/** On the side where reading begins, also when it is written in the letters of the other side. */
private fun TextView.atStart(): TextView = apply {
    gravity = Gravity.START
    textAlignment = View.TEXT_ALIGNMENT_VIEW_START
}

/** Name and age, and at the other end the blood group, because it is looked for first. */
@SuppressLint("ViewConstructor")
private class HealthHead(context: Context, private val look: Look) : LinearLayout(context) {
    private val name = ValueView(context, look, Role.Display)
    private val blood = ValueView(context, look, Role.Display)
    private val picture = ImageView(context).apply { visibility = GONE; importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO }

    var photo: Bitmap? = null
        set(value) {
            field = value
            picture.setImageBitmap(value)
            picture.visibility = if (value == null) GONE else VISIBLE
        }

    init {
        // Beside a photo the words stand in its middle.
        gravity = Gravity.CENTER_VERTICAL
        addView(picture, LayoutParams(look.px(64f), look.px(64f)).apply { marginEnd = look.px(16f) })
        addView(EndsRow(context, look, name, blood), LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f))
        ViewCompat.setAccessibilityHeading(name, true)
    }

    fun show(page: HealthPage) {
        val res = look.context.resources
        // The age is nothing without the name, so it does not stand alone in the next line.
        name.text = if (page.age == null) page.name else res.isolated(page.name) + look.comma.trim() + "\u00A0" + page.age
        name.contentDescription = if (page.age == null) page.name else "${page.name}, ${res.getString(R.string.fb_alert_health_age, page.age)}"
        blood.text = page.blood
        blood.contentDescription = page.blood?.let { res.words(R.string.fb_alert_health_blood, it) }
        blood.visibility = if (page.blood == null) GONE else VISIBLE
    }
}

/** Two texts in one row, one at each end. As soon as there is no room for both, the second stands below the first. */
@SuppressLint("ViewConstructor")
private class EndsRow(context: Context, private val look: Look, private val first: TextView, private val second: TextView) : ViewGroup(context) {
    private var stacked = false

    init {
        addView(first)
        addView(second)
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val width = MeasureSpec.getSize(widthMeasureSpec)
        val any = MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
        val shown = listOf(first, second).filter { it.visibility != GONE }
        shown.forEach { it.measure(any, any) }
        stacked = shown.size == 2 && first.measuredWidth + look.px(12f) + second.measuredWidth > width
        shown.forEach {
            look.fitWords(it, width)
            it.measure(MeasureSpec.makeMeasureSpec(width, MeasureSpec.AT_MOST), any)
        }
        val heights = shown.map { it.measuredHeight }
        setMeasuredDimension(width, if (stacked) heights.sum() + look.px(2f) else heights.maxOrNull() ?: 0)
    }

    override fun onLayout(changed: Boolean, l: Int, t: Int, r: Int, b: Int) {
        val rtl = layoutDirection == LAYOUT_DIRECTION_RTL
        fun put(view: View, start: Int, top: Int) {
            val left = if (rtl) width - start - view.measuredWidth else start
            view.layout(left, top, left + view.measuredWidth, top + view.measuredHeight)
        }
        // Next to each other they stand on one line.
        val below = if (second.visibility == GONE) 0 else (first.baseline - second.baseline).coerceAtLeast(0)
        put(first, 0, 0)
        when {
            second.visibility == GONE -> Unit
            stacked -> put(second, 0, first.measuredHeight + look.px(2f))
            else -> put(second, width - second.measuredWidth, below)
        }
    }
}

/** Something that has to be found at a glance. When it takes several lines, they are a little smaller. */
@SuppressLint("ViewConstructor", "AppCompatCustomView")
private class ValueView(context: Context, private val look: Look, private val role: Role) : TextView(context) {
    init {
        includeFontPadding = false
        setTextColor(Color.WHITE)
        // As it was written, in whatever letters.
        textDirection = TEXT_DIRECTION_FIRST_STRONG
        textAlignment = TEXT_ALIGNMENT_VIEW_START
        look.dress(this, role)
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        dress(role, widthMeasureSpec)
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
        if (role != Role.Display || lineCount < 2) return
        dress(Role.Title, widthMeasureSpec)
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
    }

    private fun dress(role: Role, widthMeasureSpec: Int) {
        look.dress(this, role)
        if (MeasureSpec.getMode(widthMeasureSpec) != MeasureSpec.UNSPECIFIED) look.fitWords(this, MeasureSpec.getSize(widthMeasureSpec))
    }
}

/** A telephone, and whom it reaches. */
@SuppressLint("ViewConstructor")
private open class CallButton(context: Context, protected val look: Look, private val fill: Int, private val stroke: Boolean) : LinearLayout(context) {
    private val icon = ImageView(context).apply { importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO }
    val label: TextView = look.text(Role.Heading, Color.WHITE).apply { importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO }

    init {
        gravity = Gravity.CENTER_VERTICAL
        isClickable = true
        isFocusable = true
        setPaddingRelative(look.px(20f), look.px(12f), look.px(20f), look.px(12f))
        addView(icon, LayoutParams(look.px(28f), look.px(28f)))
        color(armed = false)
    }

    /** [armed]: the next touch calls. */
    protected fun color(armed: Boolean) {
        val ink = if (armed) Palette.INK else Color.WHITE
        val shape = GradientDrawable().apply {
            cornerRadius = look.dp(20f)
            setColor(if (armed) Color.WHITE else fill)
            if (stroke) setStroke(look.px(1.5f), Color.WHITE.alpha(0.3f))
        }
        val mask = GradientDrawable().apply { cornerRadius = look.dp(20f); setColor(Color.WHITE) }
        background = RippleDrawable(ColorStateList.valueOf(ink.alpha(0.16f)), shape, mask)
        label.setTextColor(ink)
        icon.setImageDrawable(context.getDrawable(R.drawable.fb_alert_phone)?.mutate()?.apply { setTint(ink) })
    }

    override fun getAccessibilityClassName(): CharSequence = Button::class.java.name
}

/** Somebody to call. Where a touch calls at once, the first one only asks. */
@SuppressLint("ViewConstructor")
private class ContactButton(context: Context, look: Look, private val contact: HealthCard.Contact, private val on: HealthView.Listener) :
    CallButton(context, look, Color.TRANSPARENT, stroke = true) {
    private val relation = look.text(Role.Body, Color.WHITE, contact.relation.orEmpty())
        .apply { importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO }
    private val calm = Runnable { ask(false) }
    private var asking = false
    private val name get() = contact.name.ifBlank { contact.phone.replace(' ', '\u00A0') }

    init {
        label.atStart()
        relation.atStart()
        addView(EndsRow(context, look, label, relation), LayoutParams(0, LayoutParams.WRAP_CONTENT, 1f).apply { marginStart = look.px(14f) })
        ViewCompat.setAccessibilityLiveRegion(this, ViewCompat.ACCESSIBILITY_LIVE_REGION_POLITE)
        ask(false)
        setOnClickListener {
            if (on.callsAtOnce && !asking) return@setOnClickListener ask(true)
            ask(false)
            on.onCall(contact.phone)
        }
    }

    private fun ask(now: Boolean) {
        asking = now
        val question = look.context.resources.words(R.string.fb_alert_health_ask_call, name)
        color(armed = now)
        label.text = if (now) question else name
        relation.visibility = if (now || contact.relation.isNullOrBlank()) GONE else VISIBLE
        contentDescription = if (now) question else listOfNotNull(name, contact.relation, look.context.getString(R.string.fb_alert_call)).joinToString()
        removeCallbacks(calm)
        if (now) postDelayed(calm, ASKED_MS)
    }

    override fun onDetachedFromWindow() {
        removeCallbacks(calm)
        super.onDetachedFromWindow()
    }

    private companion object {
        const val ASKED_MS = 4000L
    }
}
