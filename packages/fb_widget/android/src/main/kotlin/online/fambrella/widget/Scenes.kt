package online.fambrella.widget

import androidx.annotation.StringRes
import java.time.Duration
import java.time.Instant
import online.fambrella.core.Face
import online.fambrella.core.Summary
import online.fambrella.core.SummaryMember
import online.fambrella.core.SummaryQuestion
import online.fambrella.core.SummarySos
import online.fambrella.core.bool
import online.fambrella.core.objects
import online.fambrella.core.text

/** Everything the widgets know at one moment. */
internal class Facts(
    val signedIn: Boolean,
    /** The licence is over, so Fambrella is off on this phone. There is no [summary] then. */
    val off: Boolean,
    /** Whether an SOS from here would reach anybody. False only while [off], and only where the server wants it so. */
    val canCall: Boolean,
    /** The person has stopped the protection of this phone. Nothing about the family arrives until it is on again. */
    val paused: Boolean,
    val summary: Summary?,
    /** The calls for help of others that reach this phone although it knows nothing else of them, because it is [off] or [paused]. */
    val calls: List<Call>,
    /** Whether the server would tell us right now if something changed. */
    val connected: Boolean,
    val heardAt: Instant?,
    /** The SOS of this phone. Never a silent one: nothing here may give it away. */
    val ownSos: OwnAlarm?,
    val press: Press?,
    /** Questions that were answered here, while the summary still shows them. */
    val answered: Set<String>,
    /** The emergency number of the country the phone is in. */
    val emergencyNumber: String,
    val now: Instant,
)

/** An SOS that is running from the person who holds this phone. */
internal data class OwnAlarm(val sosId: String, val sending: Boolean)

/** What one widget says, without where and how large. Equal scenes give equal pictures. */
internal sealed interface Scene

/** What the family widget says. */
internal data class FamilyScene(
    /** Everybody but the person who holds the phone, trouble first. */
    val people: List<Person>,
    /** Said once for the whole picture instead of under each person. */
    val across: Across?,
    val lower: Lower,
    /** What a tap opens that hits nobody in particular. */
    val home: String,
) : Scene

/** A sentence that concerns everybody in the picture, and what a tap on it does: it opens [link]. */
internal data class Across(
    val words: Line,
    val link: String? = null,
    /** Set when it stands in the place of the family, below our umbrella: what follows from it. */
    val more: Line? = null,
    val sign: Boolean = false,
)

/** One panel of the umbrella. */
internal data class Person(
    val id: String,
    val name: String,
    val face: Face,
    val panel: Panel,
    val sign: Sign?,
    val dim: Boolean,
    /** Where this person is, or what is wrong. */
    val first: Line?,
    /** Since when, or how full the battery is when it is low. */
    val second: Line?,
    /** Set when others are at the same place. They stand next to each other and share the words. */
    val shared: Shared?,
    val link: String,
    val spoken: String,
    /** An alarm or a question: this one must not be shown without words. */
    val calls: Boolean = false,
) {
    enum class Panel { Calm, Lit, Alarm }

    /** The small sign on the picture. It never stands alone: the line below says the same in words. */
    enum class Sign { LowBattery, NoSignal, Off, Hidden, Paused, Alarm }
}

/** What people at the same place have in common: where that is, and since when all of them are there. */
internal data class Shared(val place: String, val since: Line?)

/** One line under a person: the same thing said in fewer and fewer letters. */
internal data class Line(val texts: List<String>, val tone: Tone) {
    constructor(text: String, tone: Tone) : this(listOf(text), tone)

    enum class Tone { Strong, Soft, Warn, Alarm }
}

/** Somebody asks. Without [helpToken] "I'm OK" is the only answer. */
internal data class Question(val okToken: String?, val helpToken: String?, val checkinId: String)

/** The row with the buttons. */
internal sealed interface Lower {
    data class Everyday(val ok: OkFace) : Lower

    data class Asked(val question: Question) : Lower

    /** An SOS of this person is running, and a tap leads to it: see [SosScene.Running]. */
    data class OwnSos(val text: String, val link: String?) : Lower

    /**
     * Nobody is signed in, or Fambrella is off: the way in, which opens [link] or the first screen of the app. [call]
     * takes the place of an SOS that would reach nobody. [state] stands on a button too narrow for [text] when nothing
     * else says how things are.
     */
    data class Closed(val text: String, val state: String, val link: String?, val call: SosScene.Call?) : Lower
}

/** The button "I'm OK": its words, for the eye and for the ear, and what they mean. */
internal data class OkFace(val text: String, val mood: Mood, val spoken: String = text) {
    enum class Mood { SignIn, Off, Idle, Busy, Done, Waiting, Failed }
}

/** What the small "I'm OK" widget says. */
internal data class OkScene(val face: OkFace, val question: Asked?) : Scene {
    data class Asked(val asks: String, val question: Question)
}

/** What the small SOS widget says. */
internal sealed interface SosScene : Scene {
    val spoken: String

    data class Ready(val text: String, override val spoken: String) : SosScene

    /**
     * An SOS of this person is running. A tap leads to [link], or when there is none to the page of `fb_alert` that also
     * lies above the lock screen. That page only knows what was started on this phone.
     */
    data class Running(val text: String, val link: String?) : SosScene {
        override val spoken get() = text
    }

    /** Nobody would be told. The button says what it can still do: call [number]. */
    data class Call(val number: String, override val spoken: String) : SosScene
}

/**
 * Turns what is known into what the widgets say.
 *
 * A widget lies open for anybody who glances at the phone. So it never mentions a silent SOS, neither in words nor in
 * colour nor by an odd gap, whoever it belongs to: that person looks like on any other day.
 */
internal class Scenes(private val words: Words) {
    fun family(facts: Facts, clock: Clockwork): FamilyScene {
        if (!facts.signedIn) {
            // Whoever has signed out during their own SOS still finds the way to it.
            return FamilyScene(emptyList(), said(R.string.fb_widget_soon, HOME), ownSos(facts) ?: words.text(R.string.fb_widget_sign_in).let { Lower.Closed(it, it, null, call(facts)) }, HOME)
        }
        if (facts.off) return closed(facts, clock)
        val summary = facts.summary
        val home = summary.link(HOME)
        val others = summary?.members.orEmpty().filter { it.memberId != summary?.meId }
        val alarms = summary?.sos.orEmpty().filter { it.kind != SILENT && (it.memberId == null || it.memberId != summary?.meId) }
        val lower = lower(facts, clock)
        if (others.isEmpty() && alarms.isEmpty()) {
            return FamilyScene(emptyList(), said(if (summary == null) R.string.fb_widget_soon else R.string.fb_widget_alone, home), lower, home)
        }
        // What a stopped phone knows is old, and it gets older without anybody noticing. So it only names the people.
        if (facts.paused) {
            if (facts.calls.isNotEmpty()) return FamilyScene(called(facts, clock), null, lower, home)
            val faces = others.map { m ->
                Person(m.memberId, m.name.trim(), m.face, Person.Panel.Calm, null, dim = false, null, null, null, summary.link("/member/${m.memberId}"), m.name.trim())
            }
            return FamilyScene(faces, said(R.string.fb_widget_paused, "/protection"), lower, home)
        }
        val asOf = staleSince(facts, clock)
        val people = people(summary!!, others, alarms, asker(facts, clock), asOf, clock)
        val across = when {
            asOf != null -> Across(Line(listOf(words.asOf(asOf, facts.now), words.clock(asOf, facts.now)), Line.Tone.Soft))
            others.all { it.state == HIDDEN } && alarms.isEmpty() && lower !is Lower.Asked ->
                said(R.string.fb_widget_nobody_shares, summary.link("/sharing"))
            lower is Lower.Asked && people.none { it.panel == Person.Panel.Lit } ->
                said(R.string.fb_widget_how_are_you, summary.link("/checkins/${lower.question.checkinId}"))
            else -> null
        }
        return FamilyScene(people, across, lower, home)
    }

    /** The cloth stays, and the family is gone from it. But nothing says "off" while an SOS runs, whoever it belongs to. */
    private fun closed(facts: Facts, clock: Clockwork): FamilyScene {
        val own = ownSos(facts)
        val calls = called(facts, clock)
        val across = when {
            calls.isNotEmpty() -> null
            own != null -> Across(Line(BRAND, Line.Tone.Strong), LICENCE, sign = true)
            else -> Across(Line(words.text(R.string.fb_widget_closed), Line.Tone.Strong), LICENCE, Line(words.text(R.string.fb_widget_unseen), Line.Tone.Soft), sign = true)
        }
        return FamilyScene(calls, across, own ?: Lower.Closed(words.text(R.string.fb_widget_open_again), words.text(R.string.fb_widget_closed_short), LICENCE, call(facts).takeUnless { facts.canCall }), LICENCE)
    }

    private fun called(facts: Facts, clock: Clockwork): List<Person> = facts.calls.map { call ->
        val sos = SummarySos(call.sosId, call.memberId, call.name, LOUD, call.startedAt)
        alarmed(call.name, call.face, sos, clock).let { it.copy(link = it.link.inFamily(call.familyId)) }
    }

    /** Whoever is in two families lands in the one that this widget shows. */
    private fun Summary?.link(path: String): String = path.inFamily(this?.familyId)

    private fun String.inFamily(id: String?): String = if (id == null) this else "$this?family=$id"

    private fun said(@StringRes id: Int, link: String) = Across(Line(words.text(id), Line.Tone.Strong), link)

    private fun call(facts: Facts) = SosScene.Call(facts.emergencyNumber, words.text(R.string.fb_widget_spoken_call, facts.emergencyNumber))

    fun ok(facts: Facts, clock: Clockwork): OkScene {
        if (!facts.signedIn) return OkScene(OkFace(words.text(R.string.fb_widget_sign_in), OkFace.Mood.SignIn), null)
        // The family would take it for more than it is.
        if (facts.off) return OkScene(OkFace(words.text(R.string.fb_widget_closed_short), OkFace.Mood.Off, words.text(R.string.fb_widget_closed)), null)
        val asked = question(facts, clock)?.let {
            val how = words.text(R.string.fb_widget_how_are_you)
            OkScene.Asked(if (it.fromName.isBlank()) how else words.text(R.string.fb_widget_spoken_person, it.fromName.trim(), how), Question(it.okToken, it.helpToken, it.checkinId))
        }
        return OkScene(face(press(facts, clock)), asked)
    }

    fun sos(facts: Facts): SosScene {
        ownAlarm(facts)?.let { return SosScene.Running(running(it), page(it, facts)) }
        if (!facts.signedIn || !facts.canCall) return call(facts)
        return SosScene.Ready(words.text(R.string.fb_widget_sos), words.text(R.string.fb_widget_spoken_sos))
    }

    private fun running(own: OwnAlarm) = words.text(if (own.sending) R.string.fb_widget_sos_sending else R.string.fb_widget_sos_running)

    private fun page(own: OwnAlarm, facts: Facts): String? = if (facts.ownSos != null) null else facts.summary.link("/sos/${own.sosId}")

    /**
     * From when the data is, when that is worth saying. While the link stands the server would have told us, however
     * long nothing has changed; without it only what was true at the last contact is known.
     */
    private fun staleSince(facts: Facts, clock: Clockwork): Instant? {
        if (facts.connected) return null
        val at = listOfNotNull(facts.heardAt, facts.summary?.updatedAt).maxOrNull() ?: return null
        return at.takeIf { clock.past(at.plus(STALE)) }
    }

    private fun lower(facts: Facts, clock: Clockwork): Lower {
        ownSos(facts)?.let { return it }
        val question = question(facts, clock) ?: return Lower.Everyday(face(press(facts, clock)))
        return Lower.Asked(Question(question.okToken, question.helpToken, question.checkinId))
    }

    private fun ownSos(facts: Facts): Lower.OwnSos? = ownAlarm(facts)?.let { Lower.OwnSos(running(it), page(it, facts)) }

    /** The SOS of this person, also when it was started on another device of theirs. */
    private fun ownAlarm(facts: Facts): OwnAlarm? = facts.ownSos ?: facts.summary?.let { s ->
        s.sos.firstOrNull { it.memberId != null && it.memberId == s.meId && it.kind != SILENT }?.let { OwnAlarm(it.sosId, sending = false) }
    }

    /** The last press, for as long as there is something to say about it. */
    private fun press(facts: Facts, clock: Clockwork): Press? = facts.press?.takeIf {
        when (it.state) {
            Press.State.Sending, Press.State.Waiting -> true
            Press.State.Sent -> !clock.past(it.since.plus(Press.GLANCE))
            Press.State.Failed -> !clock.past(it.since.plus(Press.NOTICE))
        }
    }

    /** The open question, unless it is being answered right now. When that has failed, it comes back. */
    private fun question(facts: Facts, clock: Clockwork): SummaryQuestion? {
        // A stopped phone hears nothing from the family, so what it knows is over.
        val question = facts.summary?.question?.takeIf { !facts.paused && it.checkinId !in facts.answered } ?: return null
        val press = press(facts, clock) ?: return question
        return question.takeIf { press.state == Press.State.Failed && clock.past(press.since.plus(Press.GLANCE)) }
    }

    private fun asker(facts: Facts, clock: Clockwork): String? {
        val summary = facts.summary ?: return null
        val question = question(facts, clock) ?: return null
        return question.fromMemberId ?: summary.members.singleOrNull { it.name == question.fromName && it.memberId != summary.meId }?.memberId
    }

    private fun face(press: Press?): OkFace = when (press?.state) {
        null -> OkFace(words.text(R.string.fb_widget_ok), OkFace.Mood.Idle)
        Press.State.Sending -> OkFace(words.text(R.string.fb_widget_sending), OkFace.Mood.Busy)
        Press.State.Sent -> OkFace(press.message ?: words.text(R.string.fb_widget_sent), OkFace.Mood.Done)
        Press.State.Waiting -> OkFace(words.text(R.string.fb_widget_waiting), OkFace.Mood.Waiting)
        Press.State.Failed -> OkFace(press.message ?: words.text(R.string.fb_widget_failed), OkFace.Mood.Failed)
    }

    private fun people(summary: Summary, others: List<SummaryMember>, alarms: List<SummarySos>, asker: String?, asOf: Instant?, clock: Clockwork): List<Person> {
        val quiet = asOf != null || alarms.isNotEmpty() || asker != null
        val news = if (quiet) null else others.filter { it.state !in TROUBLE && it.placeName != null && it.since != null && !clock.past(it.since!!.plus(NEWS)) }
            .maxByOrNull { it.since!! }?.memberId
        val lit = asker ?: news
        val nobodyShares = others.all { it.state == HIDDEN }
        val isOff = summary.raw.objects("members").filter { it.bool("off") == true }.mapNotNull { it.text("memberId") }

        val alarmed = alarms.mapNotNull { it.memberId }
        val places = others.filter { it.memberId != lit && it.memberId !in alarmed }.groupBy { place(it, asOf, clock) }.filterKeys { it != null }.filterValues { it.size > 1 }
        val me = summary.members.firstOrNull { it.memberId == summary.meId }?.let { place(it, asOf, clock) }
        val shared = places.map { (place, there) ->
            val together = there.size == others.size && place == me
            val since = there.mapNotNull { it.since }.takeIf { it.size == there.size }?.max()
            Shared(place!!, when {
                asOf != null -> null
                together -> Line(words.text(R.string.fb_widget_together), Line.Tone.Soft)
                else -> since?.let { Line(words.brief(clock.span(it)), Line.Tone.Soft) }
            }) to there.map { it.memberId }
        }
        fun company(m: SummaryMember) = shared.firstOrNull { m.memberId in it.second }

        val ranked = others.withIndex().sortedWith(compareBy({ (_, m) ->
            // People at the same place stand together, where the first of them would stand.
            (company(m)?.second ?: listOf(m.memberId)).minOf { id -> others.first { it.memberId == id }.let { rank(it, it.memberId in alarmed, asker) } }
        }, { (i, m) -> company(m)?.second?.let { ids -> others.indexOfFirst { it.memberId == ids.first() } } ?: i }, { (_, m) -> rank(m, m.memberId in alarmed, asker) }, { it.index }))
        val known = ranked.map { (_, m) ->
            val alarm = alarms.firstOrNull { it.memberId == m.memberId }
            if (alarm != null) alarmed(m.name, m.face, alarm, clock) else calm(m, lit = m.memberId == lit, asks = m.memberId == asker, isOff = m.memberId in isOff, nobodyShares, company(m)?.first, asOf, clock)
        }
        // An SOS of somebody who is not in the list, for whatever reason, must not disappear.
        val strangers = alarms.filter { a -> others.none { it.memberId == a.memberId } }.map { alarmed(it.name, Face(it.name, 0, null), it, clock) }
        return (strangers + known).map { it.copy(link = summary.link(it.link)) }
    }

    /** Where somebody is right now, if that is known by a name. */
    private fun place(m: SummaryMember, asOf: Instant?, clock: Clockwork): String? =
        m.placeName?.trim()?.takeIf { it.isNotEmpty() && m.state !in AWAY && !silent(m, asOf, clock) }

    /** A phone that has been silent for a while no longer says since when somebody is there, but when that was true. */
    private fun silent(m: SummaryMember, asOf: Instant?, clock: Clockwork): Boolean {
        val until = (m.lastSeenAt ?: return false).plus(SILENCE)
        return if (asOf == null) clock.past(until) else asOf >= until
    }

    private fun rank(m: SummaryMember, alarmed: Boolean, asker: String?): Int = when {
        alarmed -> 0
        m.memberId == asker -> 1
        m.state == UNREACHABLE -> 2
        m.state == OFF -> 3
        m.state == LOW_BATTERY -> 4
        m.state == PAUSED -> 6
        m.state == HIDDEN -> 7
        else -> 5
    }

    /** The moment it began and not how long ago that was: in an emergency "15 dakikadır" is too coarse. */
    private fun alarmed(name: String, face: Face, alarm: SummarySos, clock: Clockwork): Person {
        val what = words.text(R.string.fb_widget_sos)
        val at = alarm.startedAt?.let { words.clock(it, clock.now) }
        return Person(alarm.memberId ?: alarm.sosId, name.trim(), face, Person.Panel.Alarm, Person.Sign.Alarm, dim = false,
            Line(what, Line.Tone.Alarm), at?.let { Line(it, Line.Tone.Soft) }, null, "/sos/${alarm.sosId}", spoken(name, what, at), calls = true)
    }

    private fun calm(m: SummaryMember, lit: Boolean, asks: Boolean, isOff: Boolean, nobodyShares: Boolean, shared: Shared?, asOf: Instant?, clock: Clockwork): Person {
        val place = m.placeName?.trim()?.takeIf { it.isNotEmpty() }
        val heard = m.lastSeenAt?.let { span(it, asOf, clock) }
        var sign: Person.Sign? = null
        val first: Line
        // The same time for the eye, as short as possible, and for the ear in whole words.
        var second: Pair<Line, String>? = null
        fun time(span: Span) = Line(words.brief(span), Line.Tone.Soft) to words.since(span)
        when (m.state) {
            UNREACHABLE -> {
                sign = Person.Sign.NoSignal
                first = Line(listOf(words.text(R.string.fb_widget_unreachable), words.text(R.string.fb_widget_unreachable_short)), Line.Tone.Strong)
                second = heard?.let(::time)
            }
            OFF -> {
                sign = Person.Sign.Off
                first = Line(listOf(words.text(R.string.fb_widget_off), words.text(R.string.fb_widget_off_short)), Line.Tone.Strong)
                second = heard?.let(::time)
            }
            PAUSED -> {
                sign = Person.Sign.Paused
                val texts = listOf(R.string.fb_widget_paused, R.string.fb_widget_paused_short)
                first = Line((if (isOff) listOf(R.string.fb_widget_closed, R.string.fb_widget_closed_short) + texts.last() else texts).map(words::text), Line.Tone.Strong)
                second = heard?.let(::time)
            }
            HIDDEN -> {
                sign = Person.Sign.Hidden
                first = Line(listOf(words.text(R.string.fb_widget_hidden), words.text(R.string.fb_widget_hidden_short)), Line.Tone.Soft)
            }
            else -> {
                val battery = m.battery?.takeIf { m.state == LOW_BATTERY }?.let { words.battery(it.pct) }?.let { Line(it, Line.Tone.Warn) to it.first() }
                if (m.state == LOW_BATTERY) sign = Person.Sign.LowBattery
                val since = m.since?.takeIf { place != null && !silent(m, asOf, clock) }?.let { time(span(it, asOf, clock)) }
                    ?: heard?.let { Line(listOf(words.ago(it)) + words.brief(it), Line.Tone.Soft) to words.ago(it) }
                if (place == null && battery != null) {
                    first = battery.first
                    second = since
                } else {
                    first = Line(place ?: words.text(R.string.fb_widget_on_map), Line.Tone.Strong)
                    second = battery ?: since
                }
            }
        }
        val dim = m.state in AWAY
        val asking = if (asks) Line(words.text(R.string.fb_widget_how_are_you), Line.Tone.Strong) else null
        // When nobody shares anything, one sentence says so for all of them.
        val silence = m.state == HIDDEN && nobodyShares
        return Person(m.memberId, m.name.trim(), m.face, if (lit) Person.Panel.Lit else Person.Panel.Calm,
            sign.takeUnless { silence }, dim && !silence, asking ?: first.takeUnless { silence }, second?.first.takeUnless { asks }, shared, "/member/${m.memberId}",
            spoken(m.name, (asking ?: first).texts.first(), second?.second.takeUnless { asks }), calls = asks)
    }

    private fun span(from: Instant, asOf: Instant?, clock: Clockwork): Span = if (asOf == null) clock.span(from) else Span.between(from, asOf)

    private fun spoken(name: String, first: String, second: String?): String =
        words.text(R.string.fb_widget_spoken_person, name.trim(), if (second == null) first else words.text(R.string.fb_widget_spoken_and, first, second))

    companion object {
        /** The page of the subscription. */
        const val LICENCE = "/licence"
        private const val HOME = "/home"
        private const val BRAND = "Fambrella"
        private val STALE: Duration = Duration.ofMinutes(15)
        private val SILENCE: Duration = Duration.ofMinutes(30)
        private val NEWS: Duration = Duration.ofMinutes(10)
        private const val LOW_BATTERY = "low_battery"
        private const val UNREACHABLE = "unreachable"
        private const val OFF = "off"
        private const val PAUSED = "paused"
        private const val HIDDEN = "hidden"
        private const val SILENT = "silent"
        private const val LOUD = "sos"

        /**
         * States in which nobody knows where somebody is. Every other one counts as an ordinary day, also `sos` without
         * an alarm to show: then it is a silent one, and even the gap it left would give it away.
         */
        private val AWAY = setOf(UNREACHABLE, OFF, PAUSED, HIDDEN)
        private val TROUBLE = AWAY + LOW_BATTERY
    }
}
