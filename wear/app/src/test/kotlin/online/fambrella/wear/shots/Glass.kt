package online.fambrella.wear.shots

import online.fambrella.watchlink.Summary
import online.fambrella.watchlink.WatchLink
import online.fambrella.watchlink.toIso
import online.fambrella.wear.core.Event
import online.fambrella.wear.core.Reducer
import online.fambrella.wear.core.WatchState
import online.fambrella.wear.fake.Samples
import online.fambrella.wear.fake.Scene

/** The watches the screens are looked at on: a small and a large round one, and a square one. */
enum class Glass(val label: String, val side: Int, val round: Boolean, val fontScale: Float = 1f) {
    SMALL("192", 192, true),
    LARGE("227", 227, true),
    SQUARE("square", 187, false),
    BIG_TEXT("192-big", 192, true, 1.24f);

    /** Every language on the smallest watch, where room is scarcest; elsewhere the ones that differ most. */
    val languages = when (label) {
        "192" -> listOf("tr", "de", "ar", "en", "fr", "es", "pt")
        "192-big" -> listOf("de", "ar", "fr", "pt")
        else -> listOf("tr", "de", "ar")
    }

    val qualifiers = "w${side}dp-h${side}dp-small-notlong-${if (round) "round" else "notround"}-watch-xhdpi-keyshidden-nonav"
}

const val NOW = 1_798_621_860_000L

/** Names that are longer than any page was drawn for, in the place of short ones. */
inline fun <reified T> T.withLongNames(): T = WatchLink.json.run {
    decodeFromString(encodeToString(this@withLongNames).replace("Mehmet", "Maximilian-Alexander").replace("Ayşe", "Büyükanneannem Nermin"))
}

/** Ayşe's SOS is missing from the family's data, and nobody has said how it ended. */
fun goneWithoutAWord(lang: String): WatchState =
    Reducer { "id" }.step(stateOf(Scene.SOS, lang), Event.SummaryArrived(Samples(lang, NOW).fine.copy(updatedAt = NOW.toIso())), NOW + 1_000).state

/** The state in which the watch is after [scene] has played. */
fun stateOf(scene: Scene, lang: String, longNames: Boolean = false): WatchState {
    val samples = Samples(lang, NOW)
    val reducer = Reducer { "id" }
    val events = listOfNotNull(
        Event.PhoneChanged(scene.phone),
        scene.summary(samples)?.let { summary: Summary -> Event.SummaryArrived(if (longNames) summary.withLongNames() else summary) },
        scene.alert?.let { Event.AlertArrived(it(samples).run { if (longNames) withLongNames() else this }) },
    )
    return events.fold(WatchState()) { state, event -> reducer.step(state, event, NOW).state }
}
