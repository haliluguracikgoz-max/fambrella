package online.fambrella.widget

import android.graphics.Canvas
import kotlin.math.abs
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

/** Where one face stands in the umbrella. */
internal class Place(
    /** Null for the ring that counts everybody without a place. */
    val person: Person?,
    val row: Int,
    val column: Int,
    val middle: Float,
    val top: Float,
    val nameMiddle: Float,
    val nameTop: Float,
)

/** The words under one face, or under several next to each other that are at the same place; [person] is the first of them. */
internal class Caption(val person: Person, val first: Line, val second: Line?, val middle: Float, val top: Float, val room: Float)

/** A sentence for everybody. */
internal class Spot(val across: Across, val middle: Float, val top: Float, val room: Float, val lines: Int)

/** Which lines stand under the faces. */
internal enum class Under(val names: Boolean, val places: Boolean, val times: Boolean) {
    Everything(true, true, true), PlaceAndTime(false, true, true), NameAndPlace(true, true, false), Place(false, true, false), Name(true, false, false), Nothing(false, false, false)
}

/** The umbrella with the family in it, laid out for one size. All measures are pixels. */
internal class Canopy(
    val width: Int,
    val height: Int,
    val umbrella: Umbrella,
    val columns: Int,
    /** Where each row of panels ends. */
    val edges: List<Float>,
    /** Down to where the seams part the faces of each row. */
    val seamEnds: List<Float>,
    val places: List<Place>,
    val captions: List<Caption>,
    val across: Spot?,
    /** How many people there is no place for. */
    val more: Int,
    val face: Float,
    val under: Under,
    /** The type of the names. */
    val nameRole: Role,
    /** Enlarges type and faces when there is room to spare. */
    val grow: Float,
    val drop: Float,
    /** The yellow panel of the brand, in which nobody stands. */
    val lit: Int?,
) {
    companion object {
        /**
         * Null when there is not even room for the faces, or for the sentence where there is one. [steady] keeps the
         * tips at the same height, whether a panel hangs lower or not.
         */
        fun of(people: List<Person>, across: Across?, steady: Boolean, width: Int, height: Int, corner: Float, type: Type): Canopy? {
            val ways = listOf(across, across?.brief()).distinct()
            val drop = if (steady || people.any { it.panel != Person.Panel.Calm }) type.dp(if (height < type.dp(90f)) 5f else DROP) else 0f
            val family = if (people.isEmpty()) null else ways.firstNotNullOfOrNull { CanopyPlanner(people, it, drop, width, height, corner, type).best() }
            return family ?: ways.firstNotNullOfOrNull { brand(it, yellow = people.isEmpty(), width, height, corner, type) }
        }

        /** Nobody to show: the umbrella of the logo with a sentence in it. Its yellow panel is the right one in every language, a logo is never mirrored. */
        private fun brand(across: Across?, yellow: Boolean, width: Int, height: Int, corner: Float, type: Type): Canopy? {
            if (across == null && !yellow) return null
            val high = min(height.toFloat(), type.dp(168f))
            val drop = type.dp(DROP)
            val depth = Umbrella.depth(width / 3f, high, type.density)
            val edge = high - drop - type.dp(Umbrella.SOFT)
            val umbrella = Umbrella(width.toFloat(), 3, listOf(edge), depth, corner, type.rtl, type.density)
            // Beside the yellow panel if the words have room there, otherwise without it.
            for (lit in listOf(yellow, false).distinct()) for (grow in listOf(1.3f, 1.15f, 1f)) {
                val end = if (lit) umbrella.at(if (type.rtl) 1f else 2f, edge / 2) else width.toFloat()
                val room = end - 2 * type.dp(if (width < type.dp(180f)) 10f else 16f)
                val sentence = across?.let { sentence(it, room, 3, type, grow) }
                if (sentence != null && (!sentence.whole || sentence.height > edge - depth - type.dp(16f))) continue
                val top = (edge - depth - (sentence?.height ?: 0f)) / 2 + type.dp(4f)
                val spot = across?.let { Spot(it, end / 2, top, room, 3) }
                return Canopy(width, high.toInt(), umbrella, 3, listOf(edge), listOf(top - type.dp(8f)), emptyList(), emptyList(), spot, 0, 0f, Under.Nothing, Role.Label, grow, drop,
                    if (!lit) null else if (type.rtl) 0 else 2)
            }
            return null
        }

        /** A name in one line. All names in one picture have the same [role]. */
        fun name(name: String, room: Float, role: Role, type: Type, grow: Float, color: Int): TextBlock =
            TextBlock(name, type.paint(role, color, grow, name), type.line(Role.Label, grow), room, 1)

        /**
         * The words under a face: the place in large letters, smaller when it is long, in two lines when the time can be
         * missed for it, and dots only when nothing else is left. The better they say it, the higher the quality.
         */
        fun caption(first: Line, second: Line?, room: Float, under: Under, type: Type, grow: Float, color: (Line.Tone) -> Int = { 0 }): Wording {
            val roles = if (under.names) listOf(Role.Caption) else listOf(Role.Label, Role.Small)
            val high = type.line(roles.first(), grow)
            fun block(text: String, role: Role, lines: Int) = TextBlock(text, type.paint(role, color(first.tone), grow, text), high, room, lines)
            fun one(texts: List<String>, share: Float) = texts.firstNotNullOfOrNull { t -> roles.firstOrNull { type.fits(t, it, grow, room * share) }?.let { block(t, it, 1) } }
            fun two(texts: List<String>) = if (!under.times) null else texts.firstNotNullOfOrNull { t -> roles.firstNotNullOfOrNull { r -> block(t, r, 2).takeIf { it.whole } } }
            val time = second?.takeIf { under.times }?.let { line ->
                val text = line.texts.firstOrNull { type.fits(it, Role.Caption, grow, room * AIRY) } ?: line.texts.last().takeIf { type.fits(it, Role.Caption, grow, room) }
                text?.let { TextBlock(it, type.paint(Role.Caption, color(line.tone), grow, it), type.line(Role.Caption, grow), room, 1) }
            }
            val spare = if (time == null) 0 else 2
            val best = first.texts.take(1)
            one(best, AIRY)?.let { return Wording(listOfNotNull(it, time), 6 + spare) }
            if (time == null) two(best)?.let { return Wording(listOf(it), 5) }
            one(best, 1f)?.let { return Wording(listOfNotNull(it, time), 5 + spare) }
            one(first.texts, 1f)?.let { return Wording(listOfNotNull(it, time), 4 + spare) }
            two(first.texts)?.let { return Wording(listOf(it), 4) }
            return Wording(listOfNotNull(block(first.texts.last(), roles.last(), 1), time), spare - 6)
        }

        /** The words of [across]: whole, in as few lines as possible, and in the largest type for that. */
        fun sentence(across: Across, room: Float, lines: Int, type: Type, grow: Float, color: (Line.Tone) -> Int = { 0 }): Wording {
            fun block(text: String, role: Role, tone: Line.Tone, lines: Int) = TextBlock(text, type.paint(role, color(tone), grow, text), type.line(role, grow), room, lines)
            val (texts, tone) = across.words
            val roles = if (tone == Line.Tone.Strong) listOf(Role.Label, Role.Small) else listOf(Role.Caption)
            val options = sequence { for (n in 1..lines) for (text in texts) for (role in roles) yield(block(text, role, tone, n)) }
            return Wording(listOfNotNull(
                across.title?.let { block(it, Role.Label, Line.Tone.Strong, 1) },
                options.firstOrNull { it.whole } ?: block(texts.last(), roles.last(), tone, lines),
                across.hint?.let { block(it, Role.Caption, Line.Tone.Soft, 2) },
            ))
        }

        /** How much of its panel a text may fill, and how much of that it should. */
        const val SHARE = 0.95f
        private const val AIRY = 0.9f

        /** How far a panel with a colour hangs down, in dp. */
        const val DROP = 8f

        /** How much lower everything in such a panel stands, in dp. */
        const val SINK = 4f
    }
}

/** Texts below each other in their final lines. */
internal class Wording(val blocks: List<TextBlock>, val quality: Int = 0) {
    val width: Float = blocks.maxOf { it.width }
    val height: Float = blocks.fold(0f) { sum, block -> sum + block.height }
    val whole: Boolean = blocks.all { it.whole }

    fun draw(canvas: Canvas, middle: Float, top: Float) {
        var y = top
        for (block in blocks) {
            block.draw(canvas, middle - block.room / 2f, y)
            y += block.height
        }
    }
}

/**
 * Finds the best way to hang up the umbrella in a given place. A widget can have almost any size, so every number of
 * columns and rows is tried. Seeing everybody counts most, then whole words, then since when, then air around it all.
 * Names come last: the faces and TalkBack say them too.
 */
private class CanopyPlanner(
    private val people: List<Person>,
    private val across: Across?,
    /** Room under the tips for a panel that hangs lower. */
    private val drop: Float,
    private val width: Int,
    private val height: Int,
    private val corner: Float,
    private val type: Type,
) {
    /** Distances from airy to tight: above the face, the face, between face and words, between words and arch. */
    private class Step(val pad: Float, val face: Float, val after: Float, val foot: Float)

    /** People next to each other who share their words. */
    private class Group(val row: Int, val column: Int, val people: List<Person>) {
        private val shared = people.first().shared.takeIf { people.size > 1 }
        val first: Line? = people.first().first
        val second: Line? = if (people.size > 1) shared?.since else people.first().second
        val columns get() = column until column + people.size
    }

    private inner class Draft(val columns: Int, val rows: Int, val under: Under, val grow: Float) {
        /** A person alone stands in the middle of a whole umbrella while there is room for one. */
        val panels = if (columns == 1 && people.size == 1 && width >= type.dp(200f)) 3 else columns
        val panel = width / panels.toFloat()
        val depth = Umbrella.depth(panel, height.toFloat(), type.density)
        val shown = if (people.size <= columns * rows) people else people.take((columns * rows - 1).coerceAtLeast(1))
        val groups: List<Group> = shown.chunked(columns).flatMapIndexed { row, line ->
            buildList {
                var from = 0
                for (i in 1..line.size) if (i == line.size || line[i].shared == null || line[i].shared != line[from].shared) {
                    add(Group(row, from, line.subList(from, i)))
                    from = i
                }
            }
        }
        val said = across?.let { Canopy.sentence(it, width * WIDE, 2, type, grow) }
        val nameRole: Role? = listOf(Role.Label, Role.Small).firstOrNull { role -> shown.all { type.fits(it.name, role, grow, panel * NAME) } }
        private val lead = type.line(if (under.names) Role.Caption else Role.Label, grow)
        val name = if (under.names) type.line(Role.Label, grow) else 0f
        val words = (if (under.places) lead else 0f) + if (under.times) type.line(Role.Caption, grow) else 0f

        /** Whether it tells more than who belongs to the family, and that not only about somebody at random. */
        val tells = (under.places || across != null) && (shown.size > 1 || people.size == 1 || people.first().calls)

        /** The airiest step that fits. Nothing moves closer for names, the faces do not get small for times, and very small only for an alarm or a question. */
        val step: Int? = STEPS.indices.firstOrNull { height(STEPS[it]) <= height }
            ?.takeIf { it <= if (under.names) 0 else if (under.times) 4 else if (under.places && people.first().calls) STEPS.lastIndex else STEPS.lastIndex - 1 }

        /** Null when this is no way to show them. */
        val frame: Frame? = step?.takeIf { said?.whole != false && (!under.names || nameRole != null) }?.let { Frame(this, STEPS[it]) }

        val score: Int = if (frame == null) 0 else {
            val captions = groups.sumOf { g ->
                val quality = if (!under.places) 0 else frame.wording(g)?.quality ?: 6
                // Nobody has to guess what a panel with a colour is about.
                g.people.size * quality - if (quality <= 0 && g.people.first().calls) 40 else 0
            }
            // An empty panel looks forgotten, and people who are not even counted are.
            val missing = if (people.size > shown.size && columns * rows == 1) 4 else 0
            shown.size * (if (under.names) 11 else 8) + captions - 3 * (rows - 1) - (columns * rows - people.size).coerceAtLeast(0) - missing
        }

        /** From the face to what stands under it. */
        fun after(step: Step) = if (words + name + (said?.height ?: 0f) == 0f) 0f else type.dp(step.after) * grow

        fun height(step: Step): Float = type.dp(2 * Umbrella.SOFT) + drop + depth + (said?.height ?: 0f) +
            rows * (type.dp(step.pad + step.foot) * grow + after(step) + face(step) + name + words) + (rows - 1) * type.dp(HOLLOW)

        fun face(step: Step) = min(type.dp(step.face) * grow, panel * FACE)

        /** Whether a panel has a colour. */
        fun loud(row: Int, column: Int): Boolean = column in 0 until columns && (shown.getOrNull(row * columns + column)?.panel ?: Person.Panel.Calm) != Person.Panel.Calm
    }

    /** Where everything in a draft hangs. */
    private inner class Frame(private val draft: Draft, step: Step) {
        // What is left makes the umbrella longer, up to a point.
        private val spare = min((height - draft.height(step)) / draft.rows, type.dp(28f) * draft.grow)
        private val pad = type.dp(step.pad) * draft.grow + spare * 0.45f
        private val foot = type.dp(step.foot) * draft.grow + spare * 0.55f
        val after = draft.after(step)
        val tops = mutableListOf<Float>()
        val edges = mutableListOf<Float>()
        val umbrella: Umbrella

        /** The panels get narrower towards the top, and the faces with them. */
        val face: Float

        init {
            val largest = draft.face(step)
            for (row in 0 until draft.rows) {
                // A row begins in the hollow of the arches above it.
                tops += if (row == 0) type.dp(Umbrella.SOFT) + pad else edges[row - 1] - draft.depth + pad + type.dp(HOLLOW)
                edges += tops[row] + largest + after + draft.name + draft.words + foot + draft.depth + if (row == draft.rows - 1) draft.said?.height ?: 0f else 0f
            }
            umbrella = Umbrella(width.toFloat(), draft.panels, edges, draft.depth, corner, type.rtl, type.density)
            face = min(largest, FACE * abs(umbrella.at(1f, tops[0] + largest / 2) - umbrella.at(0f, tops[0] + largest / 2)))
            // A face that had to give way stands above its words as before.
            for (row in tops.indices) tops[row] += largest - face
        }

        val first = (draft.panels - draft.columns) / 2

        /** Where the faces of a row end. There the panels are as wide as the words may be. */
        private fun chin(row: Int) = tops[row] + face - type.dp(4f)

        fun middle(row: Int, column: Float) = umbrella.at(first + column, chin(row))

        /** Where the words of a row begin and end, also those in a panel with a colour. */
        private fun lines(row: Int) = (tops[row] + face + after).let { listOf(it, it + draft.name + draft.words + type.dp(Canopy.SINK)) }

        /** Both edges of some panels beside their words, first the left one, each where it comes closest to them. */
        private fun sides(row: Int, columns: IntRange): Pair<Float, Float> {
            val (a, b) = listOf(columns.first, columns.last + 1).map { side -> lines(row).map { umbrella.at((first + side).toFloat(), it) } }
            return if (type.rtl) b.max() to a.min() else a.max() to b.min()
        }

        fun room(group: Group): Float {
            if (draft.panels > draft.columns) return width * WIDE
            val clear = type.dp(CLEAR)
            if (draft.loud(group.row, group.column)) return sides(group.row, group.columns).let { (left, right) -> right - left - 2 * clear }
            val wide = abs(middle(group.row, 1f) - middle(group.row, 0f)) * group.people.size * Canopy.SHARE
            return if (draft.loud(group.row, group.column - 1) || draft.loud(group.row, group.columns.last + 1)) wide - clear else wide
        }

        /** The words of a group as they will be drawn, without their colours. */
        fun wording(group: Group): Wording? =
            if (!draft.under.places) null else group.first?.let { Canopy.caption(it, group.second, room(group), draft.under, type, draft.grow) }

        /**
         * Words stand under the faces. But the edge of a panel with a colour can be seen all the way down, and it leans
         * while they stand upright, so they make room for it.
         */
        fun clear(row: Int, columns: IntRange, wide: Float): Float {
            val (left, right) = sides(row, columns)
            val half = wide / 2 + type.dp(CLEAR)
            val own = draft.loud(row, columns.first)
            val before = own || draft.loud(row, columns.first - 1)
            val behind = own || draft.loud(row, columns.last + 1)
            val least = if (if (type.rtl) behind else before) left + half else Float.NEGATIVE_INFINITY
            val most = if (if (type.rtl) before else behind) right - half else Float.POSITIVE_INFINITY
            return if (least > most) (least + most) / 2 else middle(row, (columns.first + columns.last + 1) / 2f).coerceIn(least, most)
        }
    }

    fun best(): Canopy? {
        val anywhere = people.any { it.first != null }
        // A sentence for everybody stands where the times would be. Without one, a name never pushes a time out.
        val unders = Under.entries.filter { (if (across == null) it != Under.NameAndPlace else !it.times) && (anywhere || !it.places) }
        val drafts = buildList {
            for (under in unders) {
                val most = min(people.size, floor(width / type.dp(if (under == Under.Nothing) NARROW else NARROWEST)).toInt()).coerceAtLeast(1)
                for (rows in 1..MOST_ROWS) for (columns in 1..most) {
                    if (rows > 1 && columns * (rows - 1) >= people.size) continue
                    Draft(columns, rows, under, 1f).takeIf { it.frame != null }?.let(::add)
                }
            }
        }
        val best = drafts.sortedByDescending { it.score - TIGHT * it.step!! * it.shown.size }.let { all -> all.firstOrNull { it.tells } ?: all.firstOrNull { !it.under.places } } ?: return null
        // Larger while the faces grow with the words and no word gets shorter for it.
        val large = GROWTH.firstNotNullOfOrNull { grow ->
            Draft(best.columns, best.rows, best.under, grow).takeIf { it.step == 0 && it.frame?.face == type.dp(STEPS[0].face) * grow && it.score == best.score && it.nameRole == best.nameRole }
        }
        return (large ?: best).let { hang(it, it.frame!!) }
    }

    private fun hang(draft: Draft, frame: Frame): Canopy {
        val dp = type::dp
        fun sink(person: Person?) = if (person != null && person.panel != Person.Panel.Calm) dp(Canopy.SINK) else 0f
        val more = people.size - draft.shown.size
        val ring = more > 0 && draft.columns * draft.rows > 1
        val places = List(draft.shown.size + if (ring) 1 else 0) { i ->
            val person = draft.shown.getOrNull(i)
            val row = i / draft.columns
            val column = i % draft.columns
            // A name and the words of the same person stand in one line below each other.
            val group = draft.groups.firstOrNull { it.row == row && it.column == column && it.people.size == 1 }
            val name = if (draft.under.names && person != null) Canopy.name(person.name, draft.panel, draft.nameRole!!, type, draft.grow, 0).width else 0f
            val words = frame.clear(row, column..column, max(name, group?.let(frame::wording)?.width ?: 0f))
            Place(person, row, frame.first + column, frame.middle(row, column + 0.5f), frame.tops[row] + sink(person), words, frame.tops[row] + frame.face + frame.after + sink(person))
        }
        val captions = draft.groups.mapNotNull { g ->
            val person = g.people.first()
            val wording = frame.wording(g) ?: return@mapNotNull null
            val middle = if (g.people.size == 1) places.first { it.person == person }.nameMiddle else frame.clear(g.row, g.columns, wording.width)
            Caption(person, g.first!!, g.second, middle, frame.tops[g.row] + frame.face + frame.after + draft.name + sink(person), frame.room(g))
        }
        val spot = across?.let { Spot(it, width / 2f, frame.tops.last() + frame.face + frame.after + draft.name + draft.words, width * WIDE, 2) }
        val high = frame.edges.last() + drop + dp(Umbrella.SOFT)
        return Canopy(width, high.toInt().coerceAtMost(height), frame.umbrella, draft.panels, frame.edges, frame.tops.map { it + frame.face + dp(4f) }, places, captions, spot, more, frame.face,
            draft.under, draft.nameRole ?: Role.Small, draft.grow, drop, lit = null)
    }

    private companion object {
        val STEPS = listOf(Step(14f, 48f, 8f, 14f), Step(13f, 48f, 7f, 9f), Step(12f, 46f, 6f, 6f), Step(10f, 42f, 5f, 4f), Step(8f, 38f, 4f, 3f), Step(6f, 34f, 3f, 2f), Step(5f, 31f, 2f, 1f), Step(4f, 24f, 2f, 0f))

        /** What each step costs for each person. */
        const val TIGHT = 0.75f
        val GROWTH = listOf(1.5f, 1.4f, 1.3f, 1.2f, 1.1f)
        const val MOST_ROWS = 4

        /** The narrowest panel for a face with words under it, and for a face alone, in dp. */
        const val NARROWEST = 48f
        const val NARROW = 36f

        /** How much lower than usual a row begins under the arches of another one, whose panels may hang into it, in dp. */
        const val HOLLOW = 6f

        /** How much of its panel a face and a name may fill, and how much of the whole width a sentence for everybody. */
        const val FACE = 0.76f
        const val NAME = 0.86f
        const val WIDE = 0.9f

        /** The least air between words and the edge of a panel with a colour, in dp. */
        const val CLEAR = 3f
    }
}
