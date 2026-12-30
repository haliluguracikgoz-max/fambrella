package online.fambrella.widget

import kotlin.math.abs
import kotlin.math.ceil
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import online.fambrella.widget.Samples.question
import online.fambrella.widget.Samples.sos
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** The umbrella in every size a home screen can give it: nothing cut, nothing on top of something else. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [37])
internal class CanopyTest {
    private val s = Samples

    private val ten = arrayOf(s.nermin.with(state = "unreachable", seen = 52), s.mehmet, s.zeynep, s.can, s.kemal, s.elif, Samples.Member("m-7", "Hüseyin", 0, "İş", 80),
        Samples.Member("m-8", "Büyükanne", 3, "Ev", 900), Samples.Member("m-9", "Deniz", 2, null, null, 12), Samples.Member("m-10", "Ece", 4, "Kütüphane", 25))

    private val families = mapOf(
        "one" to s.facts(s.summary(s.mehmet)),
        "four" to s.facts(),
        "five, one has just arrived" to s.facts(s.summary(s.mehmet, s.zeynep.with(since = 5), s.can, s.nermin, s.kemal)),
        "ten" to s.facts(s.summary(*ten)),
        "asked" to s.facts(s.summary(s.mehmet, s.zeynep, s.can, s.nermin) { question(s.mehmet) }),
        "alarm" to s.facts(s.summary(s.mehmet, s.zeynep, s.can, s.nermin, s.kemal) { sos(s.kemal, 3) }),
        "trouble" to s.facts(s.summary(s.mehmet.with(state = "hidden", place = null), s.zeynep.with(state = "unreachable", seen = 90), s.can.with(state = "off", seen = 200), s.elif.with(state = "paused", place = null))),
        "old" to s.facts(s.summary(s.mehmet, s.zeynep, s.can, s.nermin, updated = 80), connected = false, heardMinutesAgo = 80),
        "signed out" to s.facts(null, signedIn = false),
        "off" to s.facts(off = true),
        "off, and no SOS" to s.facts(off = true, canCall = false),
        "off, own SOS" to s.facts(off = true, ownSos = OwnAlarm("s-1", sending = false)),
        "off, alarm" to s.facts(off = true, calls = s.calls(s.zeynep, 3)),
        "somebody else is off" to s.facts(s.summary(s.mehmet, s.zeynep.with(state = "paused", place = null, seen = 60 * 50, off = true), s.can, s.nermin)),
    )

    private fun Glass.plan(facts: Facts, width: Float, height: Float): Pair<FamilyScene, FamilyPlan> {
        val scene = scenes.family(facts, Clockwork(facts.now))
        return scene to FamilyPlan.of(scene, px(width), px(height), px(28f).toFloat(), Type(context, lang == "ar"), words)
    }

    /** One widget of one size, and everything that is wrong with it. */
    private class Look(val glass: Glass, val scene: FamilyScene, val plan: FamilyPlan, val width: Int, val height: Int) {
        val type = Type(glass.context, glass.lang == "ar")
        val faults = mutableListOf<String>()

        fun dp(value: Float) = value * glass.density

        fun must(fine: Boolean, what: () -> String) {
            if (!fine) faults += what()
        }

        /** The words under the faces with the place they take: left, top, right, bottom. */
        fun words(canopy: Canopy) = canopy.captions.map { c ->
            val wording = Canopy.caption(c.first, c.second, c.room, canopy.under, type, canopy.grow, canopy.largest)
            Triple(c, wording, listOf(c.middle - wording.width / 2, c.top, c.middle + wording.width / 2, c.top + wording.height))
        }

        fun size() {
            val canopy = plan.canopy
            val (w, h) = when {
                canopy == null -> plan.bar.width to plan.bar.height
                plan.below -> maxOf(canopy.width, plan.bar.width) to canopy.height + plan.gap + plan.bar.height
                else -> canopy.width + plan.gap + plan.bar.width to maxOf(canopy.height, plan.bar.height)
            }
            must(w <= width && h <= height) { "takes $w x $h of $width x $height px" }
            for (button in plan.bar.buttons) {
                // A widget that is one short row high gives the buttons its whole height.
                val least = minOf(dp(40f), height.toFloat()) - 1
                must(button.height >= least && button.width >= least) { "${button.spoken} is only ${button.width / glass.density} x ${button.height / glass.density} dp" }
            }
        }

        fun people(canopy: Canopy) {
            val shown = canopy.places.mapNotNull { it.person }
            if (shown.isEmpty()) return
            must(shown.size + canopy.more == scene.people.size) { "${shown.size} faces and +${canopy.more} of ${scene.people.size}" }
            val first = scene.people.take(shown.size)
            must(shown == first || shown.dropLast(1) == first.dropLast(1) && shown.last().panel == Person.Panel.Lit && first.last().sign == null) { "somebody is left out who comes before others" }
            must(canopy.more == 0 || canopy.places.size == 1 || canopy.places.any { it.person == null }) { "nobody says that ${canopy.more} are missing" }
            for ((a, b) in canopy.places.groupBy { it.row }.values.flatMap { it.sortedBy { p -> p.middle }.zipWithNext() }) {
                must(b.middle - a.middle >= canopy.face + dp(4f)) { "${a.person?.name} touches ${b.person?.name}" }
            }
            for (place in canopy.places) {
                must(place.middle - canopy.face / 2 >= dp(4f) && place.middle + canopy.face / 2 <= canopy.width - dp(4f)) { "${place.person?.name} leaves the umbrella" }
                must(place.top + canopy.face <= canopy.edges[place.row]) { "${place.person?.name} hangs out below" }
            }
        }

        fun texts(canopy: Canopy) {
            val words = words(canopy)
            // In a place lower than any row of a home screen the colour and the sign have to do.
            for (person in canopy.places.mapNotNull { it.person }.filter { it.calls && height >= dp(72f) }) {
                must(words.any { it.first.person == person && it.second.blocks.first().whole }) { "nothing says what is the matter with ${person.name}" }
            }
            for ((caption, _, box) in words) {
                val name = caption.first.texts.first()
                val face = canopy.places.first { it.person == caption.person }
                must(box[1] >= face.top + canopy.face - 1) { "\"$name\" covers a face" }
                must(box[0] >= -1 && box[2] <= canopy.width + 1) { "\"$name\" leaves the umbrella" }
                must(box[3] <= canopy.edges[face.row] + 1) { "\"$name\" hangs out below" }
            }
            val rows = words.groupBy { (caption) -> canopy.places.first { it.person == caption.person }.row }
            for ((a, b) in rows.values.flatMap { row -> row.sortedBy { it.third[0] }.zipWithNext() }) {
                must(b.third[0] - a.third[2] >= dp(1f)) { "\"${a.first.first.texts.first()}\" touches \"${b.first.first.texts.first()}\"" }
            }
            for (place in canopy.places.filter { it.row == 0 && (it.person?.panel ?: Person.Panel.Calm) != Person.Panel.Calm }) {
                val own = words.firstOrNull { it.first.person == place.person } ?: continue
                for (y in listOf(own.third[1], own.third[3])) {
                    val edges = listOf(place.column, place.column + 1).map { canopy.umbrella.at(it.toFloat(), y) }
                    for ((caption, _, box) in rows.getValue(0)) {
                        val air = if (caption.person == place.person) minOf(box[0] - edges.min(), edges.max() - box[2])
                            else edges.minOf { if (box[0] < it && box[2] > it) 0f else minOf(abs(box[0] - it), abs(box[2] - it)) }
                        must(air >= dp(1.5f)) { "\"${caption.first.texts.first()}\" is ${air / glass.density} dp from the edge of a panel with a colour" }
                    }
                }
            }
        }
    }

    @Test
    fun `in no size is anything cut, covered or lost`() {
        val faults = mutableListOf<String>()
        for (glass in listOf(Glass("tr"), Glass("de", textScale = 1.3f), Glass("ar", dpi = 320))) for ((name, facts) in families) {
            for (w in listOf(110f, 130f, 160f, 203f, 250f, 276f, 349f, 420f, 640f)) for (h in listOf(56f, 73f, 102f, 149f, 151f, 195f, 220f, 338f, 456f)) {
                val (scene, plan) = glass.plan(facts, w, h)
                val look = Look(glass, scene, plan, glass.px(w), glass.px(h))
                look.size()
                plan.canopy?.let { look.people(it); look.texts(it) }
                faults += look.faults.map { "$name in ${glass.lang}, ${w.toInt()}x${h.toInt()} dp: $it" }
            }
        }
        assertEquals("", faults.joinToString("\n"))
    }

    @Test
    fun `in the usual sizes every word is whole and everybody is there`() {
        for (lang in listOf("en", "tr", "de", "fr", "es", "pt", "ar")) for (scale in listOf(1f, 1.3f)) {
            val glass = Glass(lang, textScale = scale)
            for (name in listOf("one", "four", "five, one has just arrived", "asked", "alarm", "trouble", "old", "signed out", "off", "off, and no SOS", "off, own SOS", "off, alarm", "somebody else is off")) for ((w, h) in listOf(276f to 220f, 349f to 220f, 349f to 338f)) {
                val (scene, plan) = glass.plan(families.getValue(name), w, h)
                val where = "$name in $lang x$scale, ${w.toInt()}x${h.toInt()} dp"
                val canopy = assertNotNull(plan.canopy, where)
                assertEquals(0, canopy.more, where)
                assertTrue(plan.bar.whole, "$where: buttons")
                val look = Look(glass, scene, plan, glass.px(w), glass.px(h))
                for ((caption, wording, _) in look.words(canopy)) assertTrue(wording.whole, "$where: ${caption.first.texts.first()}")
                canopy.across?.let { assertTrue(Canopy.sentence(it.across, it.room, it.lines, look.type, canopy.grow).whole, where) }
            }
        }
    }

    @Test
    fun `in every language there is room to say that somebody has just arrived`() {
        for (lang in listOf("en", "tr", "de", "fr", "es", "pt", "ar")) for ((w, h) in listOf(336f to 212f, 349f to 220f)) {
            val glass = Glass(lang)
            val (scene, plan) = glass.plan(s.facts(s.summary(s.mehmet, s.zeynep, s.can.with(since = 1), s.nermin, s.kemal)), w, h)
            val news = Look(glass, scene, plan, glass.px(w), glass.px(h)).words(assertNotNull(plan.canopy)).single { it.first.person.panel == Person.Panel.Lit }
            assertEquals(2, news.second.blocks.size, "$lang, ${w.toInt()}x${h.toInt()} dp")
        }
    }

    @Test
    fun `whoever does not fit is left out from the end, never the one in trouble`() {
        val (_, plan) = Glass("tr").plan(s.facts(s.summary(*ten) { sos(s.elif, 1) }), 203f, 102f)
        assertEquals("Elif", assertNotNull(plan.canopy).places.first().person?.name)
    }

    @Test
    fun `whoever has just arrived is seen and not counted, unless that would hide somebody in trouble`() {
        fun seen(vararg others: Samples.Member) = assertNotNull(Glass("tr").plan(s.facts(s.summary(*others)), 179f, 209f).second.canopy).places.map { it.person?.name }
        val can = s.can.with(since = 1)
        assertEquals(listOf("Nermin", "Can", null), seen(s.nermin, s.kemal, s.mehmet, s.zeynep, can))
        assertEquals(listOf("Kemal", "Nermin", null), seen(s.nermin, s.kemal.with(state = "unreachable", seen = 90), s.mehmet, s.zeynep, can))
    }

    @Test
    fun `a place without room for anybody shows the buttons alone`() {
        val (_, plan) = Glass("tr").plan(families.getValue("asked"), 130f, 102f)
        assertNull(plan.canopy)
        assertEquals(listOf(Button.Look.Lit, Button.Look.Help), plan.bar.buttons.map { it.look })
    }

    @Test
    fun `empty rings keep a place for the family, and no number stands in them`() {
        for (facts in listOf(families.getValue("signed out"), s.facts(null), s.facts(s.summary()))) {
            val canopy = assertNotNull(Glass("tr").plan(facts, 349f, 220f).second.canopy)
            assertEquals(4, canopy.places.size)
            assertTrue(canopy.places.all { it.person == null } && canopy.more == 0)
            assertNotNull(canopy.across)
        }
        assertEquals(2, assertNotNull(Glass("tr").plan(families.getValue("signed out"), 130f, 220f).second.canopy).places.size)
    }

    @Test
    fun `off, both sentences and our umbrella are there in the usual sizes, and the first one wherever there is any`() {
        for (lang in listOf("en", "tr", "de", "fr", "es", "pt", "ar")) for (scale in listOf(1f, 1.3f)) {
            val glass = Glass(lang, textScale = scale)
            for ((w, h) in listOf(276f to 220f, 336f to 212f, 349f to 220f, 349f to 338f)) {
                val said = assertNotNull(glass.plan(families.getValue("off"), w, h).second.canopy?.across, "$lang x$scale, ${w.toInt()}x${h.toInt()} dp").across
                assertTrue(said.sign && said.more != null, "$lang x$scale, ${w.toInt()}x${h.toInt()} dp")
            }
            for (w in listOf(130f, 203f)) {
                val canopy = assertNotNull(glass.plan(families.getValue("off"), w, 220f).second.canopy, "$lang x$scale, ${w.toInt()}x220 dp")
                assertNotNull(canopy.across)
                assertEquals(1, canopy.columns % 2, "Our umbrella hangs on a seam: $lang x$scale, ${w.toInt()}x220 dp")
            }
        }
    }

    @Test
    fun `a button too narrow for its words shows our umbrella, or says how things are where nothing else does, and never half a word`() {
        fun inner(glass: Glass, width: Float, height: Float) = glass.plan(families.getValue("off"), width, height).second.bar.buttons.first().also { assertEquals(Button.Does.LetIn, it.does) }.inner
        fun long(glass: Glass, text: String) = ceil(ButtonLabel.of(text, null, glass.px(200f).toFloat(), glass.px(56f).toFloat(), Type(glass.context, glass.lang == "ar")).width).toInt()
        val turkish = Glass("tr")
        assertEquals(long(turkish, "Yeniden aç"), inner(turkish, 203f, 220f))
        assertEquals(turkish.px(20f), inner(turkish, 130f, 220f))
        assertEquals(long(turkish, "Kapalı"), inner(turkish, 130f, 102f))
        assertEquals(Glass("fr").px(20f), inner(Glass("fr", textScale = 1.3f), 130f, 102f))
    }

    @Test
    fun `all names of a widget have one size, the one that the longest needs`() {
        val glass = Glass("de")
        val family = s.facts(s.summary(s.mehmet.with(place = "Zuhause"), s.zeynep.with(place = "Schule"), s.can.with(place = "Schule", since = 1), s.nermin.with(place = "Park"), s.kemal.with(place = "Park")))
        val canopy = assertNotNull(glass.plan(family, 336f, 212f).second.canopy)
        assertEquals(Role.Small, canopy.largest)
        assertEquals(setOf(Role.Small), Look(glass, glass.plan(family, 336f, 212f).first, glass.plan(family, 336f, 212f).second, glass.px(336f), glass.px(212f)).words(canopy).map { it.second.role }.toSet())
        assertEquals(Role.Label, assertNotNull(glass.plan(s.facts(), 336f, 212f).second.canopy).largest)
    }

    @Test
    fun `signed out, the number is there in every size`() {
        for (w in listOf(110f, 130f, 203f, 276f, 349f, 640f)) for (h in listOf(56f, 73f, 102f, 220f)) {
            val buttons = Glass("de", textScale = 1.3f).plan(families.getValue("signed out"), w, h).second.bar.buttons
            assertEquals(Button.Does.Sos, buttons.last().does, "${w.toInt()}x${h.toInt()} dp")
        }
    }

    @Test
    fun `Arabic runs the other way`() {
        val left = assertNotNull(Glass("tr").plan(s.facts(), 276f, 220f).second.canopy).places.map { it.middle }
        val right = assertNotNull(Glass("ar").plan(s.facts(), 276f, 220f).second.canopy).places.map { it.middle }
        assertEquals(left.sorted(), left)
        assertEquals(right.sortedDescending(), right)
    }
}
