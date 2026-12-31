package online.fambrella.wear.shots

import android.app.Application
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipe
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.Density
import androidx.wear.compose.material3.AppScaffold
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureRoboImage
import online.fambrella.watchlink.EndReason
import online.fambrella.watchlink.SosKind
import online.fambrella.watchlink.SosState
import online.fambrella.wear.core.Emergency
import online.fambrella.wear.core.Ending
import online.fambrella.wear.core.Notice
import online.fambrella.wear.core.NoticeKind
import online.fambrella.wear.core.Phone
import online.fambrella.wear.core.Problem
import online.fambrella.wear.core.WatchState
import online.fambrella.wear.fake.Samples
import online.fambrella.wear.fake.Scene
import online.fambrella.wear.text.title
import online.fambrella.wear.ui.AlertPage
import online.fambrella.wear.ui.AllowPage
import online.fambrella.wear.ui.AmbientPage
import online.fambrella.wear.ui.EndPage
import online.fambrella.wear.ui.Hold
import online.fambrella.wear.ui.HoldPage
import online.fambrella.wear.ui.HomePage
import online.fambrella.wear.ui.LivePage
import online.fambrella.wear.ui.NoFamilyPage
import online.fambrella.wear.ui.NoSosPage
import online.fambrella.wear.ui.NoticePage
import online.fambrella.wear.ui.OffPage
import online.fambrella.wear.ui.PassingPage
import online.fambrella.wear.ui.PersonPage
import online.fambrella.wear.ui.SilentPage
import online.fambrella.wear.ui.SosPage
import online.fambrella.wear.ui.Word
import online.fambrella.wear.ui.theme.FambrellaTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TestWatcher
import org.junit.runner.Description
import org.junit.runner.RunWith
import org.robolectric.ParameterizedRobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/** Pictures of every page, to be looked at. `-Pshots` turns them on; they end up in `app/build/shots`. */
@RunWith(ParameterizedRobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [37], application = Application::class)
class PageShots(private val glass: Glass) {
    @get:Rule(order = 0)
    val screen = object : TestWatcher() {
        override fun starting(description: Description) = RuntimeEnvironment.setQualifiers(glass.qualifiers)
    }

    @get:Rule(order = 1)
    val rule = createComposeRule()

    /** [views]: how many screens of it to see, scrolling down in between. [alone]: it covers everything, also the clock. */
    private class Shot(val name: String, val views: Int = 1, val alone: Boolean = false, val page: @Composable () -> Unit)

    /** What no text may do, in any language on any watch: lose its end, break in the middle of a word, or reach under the edge of the glass. */
    private val faults = sortedSetOf<String>()

    @Test
    fun pages() {
        var shown by mutableStateOf<Pair<String, Shot>?>(null)
        rule.mainClock.autoAdvance = false
        rule.setContent {
            shown?.let { (lang, shot) ->
                key(lang, shot) {
                    CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, glass.fontScale)) {
                        FambrellaTheme(lang) { if (shot.alone) shot.page() else AppScaffold { shot.page() } }
                    }
                }
            }
        }
        val only = System.getProperty("shots.only")?.toRegex()
        for (lang in Glass.SMALL.languages) {
            for (shot in shots(lang)) {
                // A few words over the whole screen, which cannot be scrolled: these have to fit everywhere.
                if (lang !in glass.languages && !shot.alone) continue
                if (only != null && !only.containsMatchIn(shot.name)) continue
                rule.runOnUiThread {
                    shown = lang to shot
                    Snapshot.sendApplyNotifications()
                }
                rule.mainClock.advanceTimeBy(1_500)
                capture(shot.name, 1, lang)
                look(shot.name, lang, shot.alone && glass.round)
                for (view in 2..shot.views) {
                    rule.onAllNodes(hasScrollAction()).onFirst().performTouchInput {
                        swipe(center.copy(y = height * 0.85f), center.copy(y = height * 0.15f), durationMillis = 600)
                    }
                    rule.mainClock.advanceTimeBy(1_500)
                    capture(shot.name, view, lang)
                    look(shot.name, lang)
                }
            }
        }
        assertEquals("", faults.joinToString("\n"))
    }

    private fun look(page: String, lang: String, still: Boolean = false) {
        val middle = rule.onRoot().fetchSemanticsNode().size.width / 2f
        val texts = rule.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsActions.GetTextLayoutResult), useUnmergedTree = true)
        for (node in texts.fetchSemanticsNodes()) {
            val found = mutableListOf<TextLayoutResult>()
            if (node.config[SemanticsActions.GetTextLayoutResult].action?.invoke(found) != true) continue
            val layout = found.first()
            val text = layout.layoutInput.text.text
            val lines = (0 until layout.lineCount).map { text.substring(layout.getLineStart(it), layout.getLineEnd(it)) }
            val torn = lines.zipWithNext().any { (line, next) -> line.last().isLetterOrDigit() && next.first().isLetterOrDigit() }
            val untied = lines.dropLast(1).any { it.endsWith('\u00A0') }
            val cut = layout.hasVisualOverflow || (0 until layout.lineCount).any(layout::isLineEllipsized)
            val edge = still && !node.positionInRoot.let { layout.inside(it, middle) }
            if (torn || untied || cut || edge) faults += "$lang-${glass.label} $page: ${lines.joinToString(" | ")}${if (cut) " …" else ""}${if (edge) " )" else ""}"
        }
    }

    /** Whether every line at [place] lies within the round glass, from the top of its letters to where they stand. */
    private fun TextLayoutResult.inside(place: Offset, radius: Float): Boolean = (0 until lineCount).all { line ->
        val letter = with(layoutInput.density) { layoutInput.style.fontSize.toPx() }
        val base = getLineBaseline(line)
        listOf(getLineLeft(line), getLineRight(line)).all { x ->
            listOf(base - letter * 0.7f, base).all { y -> (place + Offset(x - radius, y - radius)).getDistance() <= radius - 2 * layoutInput.density.density }
        }
    }

    @OptIn(ExperimentalRoborazziApi::class)
    private fun capture(name: String, view: Int, lang: String) = rule.onRoot().captureRoboImage(
        "build/shots/$name-$view/$lang-${glass.label}.png",
        RoborazziOptions(recordOptions = RoborazziOptions.RecordOptions(applyDeviceCrop = true)),
    )

    private fun shots(lang: String): List<Shot> {
        val samples = Samples(lang, NOW)
        val fine = stateOf(Scene.FINE, lang)
        val trouble = stateOf(Scene.TROUBLE, lang)
        val away = stateOf(Scene.AWAY, lang)

        fun home(name: String, state: WatchState, views: Int = 1, allow: Boolean = false) = Shot("home-$name", views) {
            HomePage(state, NOW, remember { Hold {} }, {}, {}, {}, openAllow = if (allow) ({}) else null)
        }

        fun person(name: String, state: WatchState, id: String) = Shot("person-$name", 2) {
            PersonPage(state.family!!.members.first { it.memberId == id }, state, NOW, {})
        }

        fun nobody(name: String, scene: Scene, waited: Boolean = false, views: Int = 1) = Shot("nobody-$name", views) {
            NoFamilyPage(stateOf(scene, lang), waited, remember { Hold {} }, {}, {}, {}, {})
        }

        fun off(name: String, state: WatchState, views: Int = 2, allow: Boolean = false) = Shot("off-$name", views) {
            OffPage(state, NOW, remember { Hold {} }, {}, {}, {}, {}, if (allow) ({}) else null)
        }

        fun alert(name: String, state: WatchState, views: Int = 1) = Shot("alert-$name", views) {
            AlertPage(state.alerts.first(), state, NOW + 18_000, {}, {})
        }

        fun live(name: String, emergency: Emergency, phone: Phone = Phone.CONNECTED, views: Int = 2, lock: Boolean = true) =
            Shot("live-$name", views) { LivePage(fine.copy(phone = phone, emergency = emergency), lock, {}, {}, {}) }

        fun notice(kind: NoticeKind) = Shot("notice-${kind.name.lowercase()}", alone = true) { NoticePage(Notice(kind, NOW)) {} }

        val call = Emergency("s", SosKind.SOS, NOW, "r", left = true)
        val taken = call.copy(acceptedAt = NOW)
        fun reached(step: Int) = taken.copy(state = SosState.SENT, people = samples.mine("s", SosKind.SOS, step).people.sortedByDescending { it.state })

        fun long(scene: Scene) = stateOf(scene, lang, longNames = true)
        val longNames = if (lang !in setOf("tr", "de")) emptyList() else listOf(
            home("long", long(Scene.TROUBLE), 3),
            home("long-sos", long(Scene.SOS)),
            home("long-question", long(Scene.QUESTION)),
            person("long", long(Scene.FINE), "m-ayse"),
            person("long-hyphen", long(Scene.TROUBLE), "m-mehmet"),
            alert("long-sos", long(Scene.SOS), 2),
            alert("long-crash", long(Scene.CRASH), 2),
            alert("long-sos-silent", long(Scene.SILENT_SOS), 2),
            alert("long-siren", long(Scene.SIREN)),
            alert("long-checkin", long(Scene.CHECKIN)),
            alert("long-timer", long(Scene.TIMER), 2),
            alert("long-unanswered", long(Scene.UNANSWERED), 2),
            alert("long-expired", long(Scene.EXPIRED), 2),
            Shot("live-long", 3) {
                LivePage(long(Scene.FINE).copy(emergency = reached(4).run { copy(people = people.map { it.withLongNames() }) }), true, {}, {}, {})
            },
        )

        return longNames + listOf(
            home("fine", fine, 3),
            home("trouble", trouble, 3),
            home("question", stateOf(Scene.QUESTION, lang), 2),
            home("question-auto", stateOf(Scene.WONDERING, lang)),
            home("sos-other", stateOf(Scene.SOS, lang)),
            home("paused", stateOf(Scene.PAUSED, lang), 3),
            home("member-off", stateOf(Scene.MEMBER_OFF, lang), 3),
            home("silent-other", stateOf(Scene.SILENT_SOS, lang), 2),
            home("my-pause", stateOf(Scene.MY_PAUSE, lang)),
            home("away", away, 2),
            home("old", stateOf(Scene.OLD, lang)),
            home("ending", away.copy(endings = listOf(Ending("s", EndReason.SAFE, "r", NOW, 0, NOW)))),
            home("alone", stateOf(Scene.ALONE, lang), 2),
            home("allow", stateOf(Scene.ALONE, lang), 3, allow = true),
            home("sos-running", fine.copy(emergency = reached(4)), 2),
            home("alert", stateOf(Scene.HELP, lang)),
            home("alert-siren", stateOf(Scene.SIREN, lang)),
            home("alert-gone", goneWithoutAWord(lang)),
            person("fine", fine, "m-mehmet"),
            person("off", trouble, "m-can"),
            person("paused", stateOf(Scene.PAUSED, lang), "m-mehmet"),
            person("licence", stateOf(Scene.MEMBER_OFF, lang), "m-mehmet"),
            person("sos", stateOf(Scene.SOS, lang), "m-ayse"),
            person("silent", stateOf(Scene.SILENT_SOS, lang), "m-ayse"),
            Shot("sos", 3) { SosPage(fine, remember { Hold {} }, {}, {}, {}) },
            Shot("sos-away", 2) { SosPage(away, remember { Hold {} }, {}, {}, {}) },
            Shot("silent", 3) { SilentPage {} },
            Shot("hold", alone = true) { HoldPage { 0.62f } },
            Shot("hold-released", alone = true) { Word(androidx.compose.ui.res.stringResource(online.fambrella.wear.R.string.sos_released), {}) },
            live("waiting", call.copy(left = false), Phone.AWAY),
            live("sending", call),
            live("no-answer", call.copy(tries = 4)),
            live("refused", call.copy(refusal = "")),
            live("sent", taken.copy(state = SosState.SENT)),
            live("people", reached(4), views = 3),
            live("no-lock", reached(3), views = 3, lock = false),
            live("sms", taken.copy(state = SosState.SMS)),
            Shot("end-safe") { EndPage(EndReason.SAFE, told = true) {} },
            Shot("end-mistake") { EndPage(EndReason.MISTAKE, told = true) {} },
            Shot("end-cancel") { EndPage(EndReason.MISTAKE, told = false) {} },
            nobody("signed-out", Scene.SIGNED_OUT, views = 2),
            nobody("no-app", Scene.NO_APP, views = 2),
            nobody("waiting", Scene.NOTHING),
            nobody("no-data", Scene.NOTHING, waited = true, views = 2),
            nobody("away", Scene.AWAY_NEW, views = 2),
            off("plain", stateOf(Scene.OFF, lang)),
            off("closed", stateOf(Scene.CLOSED, lang), 3),
            off("away", stateOf(Scene.OFF, lang).copy(phone = Phone.AWAY), 3, allow = true),
            off("alert", stateOf(Scene.OFF, lang).copy(alerts = stateOf(Scene.SOS, lang).alerts)),
            off("sos-running", stateOf(Scene.CLOSED, lang).copy(emergency = reached(4))),
            Shot("no-sos", 2) { NoSosPage(stateOf(Scene.CLOSED, lang)) {} },
            Shot("allow", 2) { AllowPage {} },
            alert("sos", stateOf(Scene.SOS, lang), 2),
            alert("crash", stateOf(Scene.CRASH, lang), 2),
            alert("sos-silent", stateOf(Scene.SILENT_SOS, lang), 3),
            alert("sos-coming", stateOf(Scene.SOS, lang).run { copy(alerts = alerts.map { it.copy(coming = true) }) }),
            alert("sos-coming-later", stateOf(Scene.SOS, lang).run { copy(alerts = alerts.map { it.copy(coming = true, note = samples.offline) }) }),
            alert("siren", stateOf(Scene.SIREN, lang)),
            alert("siren-failed", stateOf(Scene.SIREN, lang).run { copy(alerts = alerts.map { it.copy(problem = Problem(NoticeKind.NO_PHONE)) }) }),
            alert("checkin", stateOf(Scene.CHECKIN, lang), 2),
            alert("checkin-loud", stateOf(Scene.CHECKIN_LOUD, lang), 2),
            alert("checkin-auto", stateOf(Scene.CHECKIN_AUTO, lang)),
            alert("checkin-failed", stateOf(Scene.CHECKIN, lang).run { copy(alerts = alerts.map { it.copy(problem = Problem(NoticeKind.NO_PHONE)) }) }),
            alert("checkin-note", stateOf(Scene.CHECKIN_NOTE, lang), 2),
            alert("timer", stateOf(Scene.TIMER, lang), 2),
            alert("timer-late", stateOf(Scene.TIMER, lang).run { copy(alerts = alerts.map { it.copy(due = null) }) }),
            alert("timer-failed", stateOf(Scene.TIMER, lang).run { copy(alerts = alerts.map { it.copy(problem = Problem(NoticeKind.NO_PHONE)) }) }),
            alert("help", stateOf(Scene.HELP, lang), 2),
            alert("unanswered", stateOf(Scene.UNANSWERED, lang), 3),
            alert("timer-other", stateOf(Scene.TIMER_OVER, lang), 2),
            alert("safe", stateOf(Scene.SAFE, lang)),
            alert("expired", stateOf(Scene.EXPIRED, lang), 2),
            alert("ended", stateOf(Scene.ENDED, lang), 2),
            alert("gone", goneWithoutAWord(lang)),
        ) + NoticeKind.entries.map(::notice) + listOf(
            Shot("notice-later", alone = true) { NoticePage(Notice(NoticeKind.OK_SENT, NOW, samples.offline)) {} },
            Shot("passing", alone = true) { PassingPage(sending = true) },
            Shot("ambient", alone = true) {
                val state = fine.copy(emergency = reached(4))
                AmbientPage(androidx.compose.ui.platform.LocalResources.current.title(state.emergency!!, state.phone), NOW)
            },
        )
    }

    companion object {
        @JvmStatic
        @ParameterizedRobolectricTestRunner.Parameters(name = "{0}")
        fun glasses() = Glass.entries.toList()
    }
}
