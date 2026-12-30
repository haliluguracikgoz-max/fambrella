package online.fambrella.widget

import android.graphics.Canvas
import androidx.annotation.DrawableRes
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min

/**
 * Words in the middle of a button, with an icon before them when both have room. Narrow buttons give up the icon,
 * then the larger type, then the single line. Only where no word fits, the icon stands alone.
 */
internal class ButtonLabel private constructor(
    private val text: String,
    private val icon: Int?,
    private val room: Float,
    private val height: Float,
    private val type: Type,
    private val px: Float,
    private val lines: Int,
) {
    private val scale = max(1f, px / type.sp(15f))
    private val size = type.dp(20f) * scale
    private val gap = type.dp(8f) * scale
    private val alone = lines == 0
    private val beside = icon != null && lines == 1 && block(0).width + size + gap <= room

    private fun block(color: Int) = TextBlock(text, type.paint(600, px, color, text), px * LINE, room, lines.coerceAtLeast(1))

    /** False when letters are missing or only the icon is left. */
    val whole: Boolean = !alone && block(0).whole

    val width: Float = when {
        alone -> size
        beside -> block(0).width + size + gap
        else -> block(0).width
    }

    /** Draws the label with its left end at [left] and in the middle of the height of the button. */
    fun draw(canvas: Canvas, left: Float, top: Float, color: Int) {
        val iconTop = top + (height - size) / 2
        if (alone) {
            if (icon != null) type.icon(canvas, icon, left, iconTop, size, color)
            return
        }
        val block = block(color)
        val lead = if (beside && !type.rtl) size + gap else 0f
        // The block centres its lines in the room it was given.
        block.draw(canvas, left + lead - (block.room - block.width) / 2, top + (height - block.height) / 2)
        if (beside) type.icon(canvas, icon!!, if (type.rtl) left + width - size else left, iconTop, size, color)
    }

    companion object {
        private const val LINE = 4 / 3f

        /** Labels of buttons that stand next to each other. All get the largest type in which every one of them is whole. */
        fun of(texts: List<Pair<String, Int?>>, room: Float, height: Float, type: Type, largest: Float = 15f): List<ButtonLabel> {
            val sizes = listOf(largest, 15f, 14f, 13f).distinct().map { type.sp(it) }
            fun fits(text: String, px: Float, lines: Int): Boolean {
                val paint = type.paint(600, px, 0, text)
                if (lines == 1) return paint.measureText(text) <= room
                return 2 * px * LINE <= height - type.dp(6f) && TextBlock(text, paint, px * LINE, room, 2).whole
            }
            for (lines in 1..2) for (px in sizes) if (texts.all { fits(it.first, px, 1) || lines == 2 && fits(it.first, px, 2) }) {
                return texts.map { (text, icon) -> ButtonLabel(text, icon, room, height, type, px, if (fits(text, px, 1)) 1 else 2) }
            }
            return texts.map { (text, icon) -> ButtonLabel(text, icon, room, height, type, sizes.last(), if (icon == null) 1 else 0) }
        }

        fun of(text: String, icon: Int?, room: Float, height: Float, type: Type, largest: Float = 15f): ButtonLabel =
            of(listOf(text to icon), room, height, type, largest).single()
    }
}

/** A handset above the emergency number, on every red button from which nobody would be told. */
internal class CallSign(private val number: String, private val type: Type, private val icon: Float, private val px: Float, private val gap: Float) {
    private val line = px * 14 / 13

    fun draw(canvas: Canvas, x: Float, y: Float, color: Int) {
        val top = y - (icon + gap + line) / 2
        type.icon(canvas, R.drawable.fb_widget_ic_call, x - icon / 2, top, icon, color)
        type.centred(canvas, number, 700, px, x, top + icon + gap + line / 2, color)
    }
}

/** One button of the family widget. All of them are pills, and a pill as high as wide is round. */
internal class Button(
    val look: Look,
    val does: Does,
    val spoken: String,
    val width: Int,
    val height: Int,
    /** How much of the width the words in it take. */
    val inner: Int,
    val draw: (Canvas, Int) -> Unit,
) {
    enum class Does { LetIn, Ok, AnswerOk, AnswerHelp, Sos, OpenSos, Nothing }

    enum class Look(@DrawableRes val ground: Int, val ink: (Palette) -> Int) {
        Calm(R.drawable.fb_widget_button_calm, { it.ink }),
        Busy(R.drawable.fb_widget_button_calm, { it.inkSoft }),
        Help(R.drawable.fb_widget_button_calm, { it.sosText }),
        Main(R.drawable.fb_widget_button_main, { it.onAction }),
        Lit(R.drawable.fb_widget_button_lit, { it.onSun }),
        Done(R.drawable.fb_widget_button_done, { it.onSafe }),
        Sos(R.drawable.fb_widget_button_sos, { it.onSos }),
    }
}

/** The buttons of the family widget, next to each other or [stacked]. */
internal class Bar(val buttons: List<Button>, val stacked: Boolean, gap: Int) {
    private val gaps = (buttons.size - 1).coerceAtLeast(0) * gap
    val width: Int = if (stacked) buttons.maxOfOrNull { it.width } ?: 0 else buttons.sumOf { it.width } + gaps
    val height: Int = if (stacked) buttons.sumOf { it.height } + gaps else buttons.maxOfOrNull { it.height } ?: 0

    /** Whether every button says in words what it does. */
    var whole: Boolean = true
        private set

    /** Builds the buttons for what a widget has to offer right now. */
    class Maker(private val lower: Lower, private val type: Type, private val words: Words) {
        private val gap = type.dp(GAP).toInt()

        /** For the place below the umbrella, the better ones first, or [alone] where there is no room for an umbrella. */
        fun below(width: Int, high: Int, alone: Boolean = false): List<Bar> = when (lower) {
            is Lower.Everyday -> listOf(Bar(listOf(ok(lower.ok, width - gap - high, high), sos(high)), stacked = false, gap))
            is Lower.Asked -> {
                val part = (width - gap) / 2
                val row = answers(lower.question, if (lower.question.helpToken == null) width else part, high)
                val low = type.dp(48f).toInt()
                if (row.whole) listOf(row) else listOf(answers(lower.question, width, min(high, low), stacked = true), row)
            }
            is Lower.OwnSos -> listOf(Bar(listOf(running(lower, width, high)), stacked = false, gap))
            is Lower.Closed -> listOf(Bar(listOf(letIn(lower, width - gap - high, high, alone), red(lower, high)), stacked = false, gap))
        }

        /** For the place beside the umbrella, in a widget of this size. */
        fun beside(width: Int, height: Int): Bar {
            val round = type.dp(ROUND).toInt()
            val half = min(round, (height - gap) / 2)
            return when (lower) {
                is Lower.Everyday -> when {
                    width >= type.dp(400f) -> min(round, height).let { high ->
                        val label = ButtonLabel.of(lower.ok.text, lower.ok.mood.icon, type.dp(150f), high.toFloat(), type)
                        Bar(listOf(ok(lower.ok, ceil(label.width + type.dp(40f)).toInt(), high), sos(high)), stacked = false, gap)
                    }
                    half >= type.dp(40f) -> Bar(listOf(ok(lower.ok, half, half), sos(half)), stacked = true, gap)
                    else -> min(round, height).let { Bar(listOf(ok(lower.ok, it, it), sos(it)), stacked = false, gap) }
                }
                is Lower.Asked -> {
                    val texts = texts(lower.question)
                    // One below the other, or next to each other where that would make them too low for a finger.
                    val stacked = texts.size == 1 || half >= type.dp(40f)
                    val high = if (texts.size > 1 && stacked) half else min(round, height)
                    val most = if (stacked) width * 0.54f else width * 0.36f
                    val labels = ButtonLabel.of(texts.map { it to null }, most - type.dp(2 * SIDE), high.toFloat(), type)
                    val part = ceil(labels.maxOf { it.width } + type.dp(2 * SIDE)).toInt()
                    val all = if (stacked) part else texts.size * part + gap
                    if (labels.all { it.whole } && width - all - gap >= type.dp(LEAST)) answers(lower.question, part, high, stacked)
                    // Without the face of the one who asks beside them, the likely answer is yellow itself.
                    else answers(lower.question, if (stacked) width else (width - gap) / texts.size, high, stacked, lit = true)
                }
                is Lower.OwnSos -> {
                    val high = min(round, height)
                    val label = ButtonLabel.of(lower.text, null, width * 0.5f - type.dp(2 * SIDE), high.toFloat(), type)
                    val part = ceil(label.width + type.dp(2 * SIDE)).toInt()
                    Bar(listOf(running(lower, if (label.whole && width - part - gap >= type.dp(LEAST)) part else width, high)), stacked = false, gap)
                }
                is Lower.Closed -> {
                    // The red button is all that has to be there. A tap on the umbrella leads in, too.
                    val high = min(round, height)
                    val label = ButtonLabel.of(lower.text, null, width * 0.4f - type.dp(2 * SIDE), high.toFloat(), type)
                    val part = ceil(label.width + type.dp(2 * SIDE)).toInt()
                    val fits = label.whole && width - part - high - 2 * gap >= type.dp(SENTENCE)
                    Bar(listOfNotNull(if (fits) letIn(lower, part, high) else null, red(lower, high)), stacked = false, gap)
                }
            }
        }

        private fun texts(question: Question) =
            listOfNotNull(words.text(R.string.fb_widget_ok), words.text(R.string.fb_widget_help).takeIf { question.helpToken != null })

        private fun answers(question: Question, part: Int, high: Int, stacked: Boolean = false, lit: Boolean = false): Bar {
            val texts = texts(question)
            val labels = ButtonLabel.of(texts.map { it to null }, part - type.dp(2 * SIDE), high.toFloat(), type)
            val buttons = labels.mapIndexed { i, label ->
                val look = if (i > 0) Button.Look.Help else if (lit) Button.Look.Lit else Button.Look.Main
                button(look, if (i == 0) Button.Does.AnswerOk else Button.Does.AnswerHelp, texts[i], part, high, label)
            }
            return Bar(buttons, stacked, gap).also { it.whole = labels.all { label -> label.whole } }
        }

        private fun ok(ok: OkFace, width: Int, high: Int): Button {
            val (look, does) = when (ok.mood) {
                OkFace.Mood.Done -> Button.Look.Done to Button.Does.Nothing
                OkFace.Mood.Busy -> Button.Look.Busy to Button.Does.Nothing
                else -> Button.Look.Calm to Button.Does.Ok
            }
            return button(look, does, ok.text, width, high, ButtonLabel.of(ok.text, ok.mood.icon, width - type.dp(2 * SIDE), high.toFloat(), type))
        }

        private fun sos(size: Int): Button {
            val text = words.text(R.string.fb_widget_sos)
            return Button(Button.Look.Sos, Button.Does.Sos, words.text(R.string.fb_widget_spoken_sos), size, size, size) { canvas, ink ->
                type.centred(canvas, text, 700, size * 0.26f, size / 2f, size / 2f, ink)
            }
        }

        private fun call(call: SosScene.Call, size: Int): Button {
            val sign = CallSign(call.number, type, size * 20 / 56f, size * 13 / 56f, size / 56f)
            return Button(Button.Look.Sos, Button.Does.Sos, call.spoken, size, size, size) { canvas, ink -> sign.draw(canvas, size / 2f, size / 2f, ink) }
        }

        private fun red(lower: Lower.Closed, size: Int) = lower.call?.let { call(it, size) } ?: sos(size)

        private fun letIn(lower: Lower.Closed, width: Int, high: Int, alone: Boolean = false): Button {
            fun label(text: String, icon: Int?) = ButtonLabel.of(text, icon, width - type.dp(2 * SIDE), high.toFloat(), type)
            val icon = if (lower.link == null) R.drawable.fb_widget_ic_sign_in else R.drawable.fb_widget_ic_umbrella
            val label = label(lower.text, null).takeIf { it.whole } ?: label(if (alone) lower.state else lower.text, icon)
            return button(Button.Look.Calm, Button.Does.LetIn, lower.text, width, high, label)
        }

        private fun running(own: Lower.OwnSos, width: Int, high: Int) =
            button(Button.Look.Sos, Button.Does.OpenSos, own.text, width, high, ButtonLabel.of(own.text, null, width - type.dp(2 * SIDE), high.toFloat(), type))

        private fun button(look: Button.Look, does: Button.Does, text: String, width: Int, high: Int, label: ButtonLabel): Button {
            val inner = min(ceil(label.width).toInt(), width)
            return Button(look, does, text, width, high, inner) { canvas, ink -> label.draw(canvas, 0f, 0f, ink) }
        }
    }

    companion object {
        /** Between two buttons, and between them and the umbrella beside them, in dp. */
        const val GAP = 8f

        /** The usual height of a button and the largest size of a round one, in dp. */
        const val ROUND = 56f

        /** The narrowest umbrella, for a single person, and one for a sentence, in dp. */
        const val LEAST = 56f
        private const val SENTENCE = 130f
        private const val SIDE = 12f
    }
}

/** The whole family widget: the umbrella, and the buttons [below] or beside it. */
internal class FamilyPlan private constructor(
    /** Null where only the buttons have room. */
    val canopy: Canopy?,
    val bar: Bar,
    val below: Boolean,
    /** Between umbrella and buttons. */
    val gap: Int,
) {
    companion object {
        fun of(scene: FamilyScene, width: Int, height: Int, corner: Float, type: Type, words: Words): FamilyPlan {
            val maker = Bar.Maker(scene.lower, type, words)
            fun canopy(steady: Boolean, width: Int, height: Int) = if (width < type.dp(Bar.LEAST) || height <= 0) null else Canopy.of(scene.people, scene.across, steady, width, height, corner, type)
            if (height >= type.dp(LOW)) {
                val roomy = height >= type.dp(196f)
                val gap = type.dp(if (roomy) 10f else 4f).toInt()
                for (bar in maker.below(width, type.dp(if (roomy) Bar.ROUND else 48f).toInt())) {
                    val canopy = canopy(steady = true, width, height - bar.height - gap) ?: continue
                    return FamilyPlan(canopy, bar, below = true, gap)
                }
            }
            val bar = maker.beside(width, height)
            val gap = type.dp(Bar.GAP).toInt()
            val canopy = canopy(steady = false, width - bar.width - gap, height)
            // Where only the buttons have room, they take all of it and have words.
            val wide = canopy == null && !bar.stacked && (scene.lower is Lower.Everyday || scene.lower is Lower.Closed)
            return if (wide) FamilyPlan(null, maker.below(width, min(height, type.dp(Bar.ROUND).toInt()), alone = true).first(), below = false, 0) else FamilyPlan(canopy, bar, below = false, gap)
        }

        /** Below this height the buttons stand beside the umbrella, in dp. */
        private const val LOW = 150f
    }
}
