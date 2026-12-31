package online.fambrella.alert.own

import android.content.Context
import java.time.Instant
import online.fambrella.alert.Moment
import online.fambrella.alert.R
import online.fambrella.alert.own.SosPage.Button
import online.fambrella.alert.own.SosPage.Button.Style
import online.fambrella.alert.own.SosPage.Disc
import online.fambrella.alert.own.SosPage.Does
import online.fambrella.alert.own.SosPage.Person
import online.fambrella.alert.own.SosPage.Person.State
import online.fambrella.alert.sms.Phones
import online.fambrella.alert.sos.SosPlan
import online.fambrella.alert.sos.SosRecord
import online.fambrella.alert.sos.SosRecord.Sms
import online.fambrella.alert.sos.SosSetup
import online.fambrella.alert.sos.SosView
import online.fambrella.alert.ui.ago
import online.fambrella.alert.ui.isolated
import online.fambrella.alert.ui.words
import online.fambrella.core.Face
import online.fambrella.core.Reach
import online.fambrella.core.SosEnd
import online.fambrella.core.SummaryMember

/** What the screen of an own SOS shows. The view knows nothing else, so that it can be looked at without a phone. */
internal data class SosPage(
    val title: String,
    val line: String? = null,
    val disc: Disc,
    /** The family above it like an umbrella. */
    val people: List<Person> = emptyList(),
    /** One sentence, only for what the faces do not make obvious. */
    val note: String? = null,
    val buttons: List<Button> = emptyList(),
) {
    sealed interface Disc {
        /** The button that starts an SOS when it is held for [lengthMs]. */
        data class Press(val lengthMs: Long) : Disc

        /** How long the SOS has been running since [sinceMs] on the clock of `SystemClock.elapsedRealtime`. */
        data class Runs(val sinceMs: Long) : Disc

        /** The emergency number, where nobody else can help. */
        data class Number(val number: String) : Disc

        /** It is over. */
        data object Done : Disc
    }

    data class Person(
        val key: String,
        val face: Face,
        val state: State,
        val phone: String?,
        /** "Set off 12 minutes ago", where that is no longer new. */
        val setOff: String? = null,
    ) {
        enum class State {
            /** Will be told. */
            Meant,
            Sending,
            Reached,
            Seen,
            Coming,
            Texted,
            Unreached;

            /** Whether this person has reacted. */
            val answers get() = this == Seen || this == Coming
        }
    }

    data class Button(val label: String, val style: Style, val does: Does) {
        enum class Style { Filled, Outline, Red, Quiet }
    }

    sealed interface Does {
        data object Start : Does

        /** Has to be held. */
        data object Safe : Does
        data object Mistake : Does
        data object Emergency : Does

        /** Opens the finished message in the SMS app. */
        data class Text(val key: String) : Does

        /** Opens the page of the app that says how it goes on. */
        data object Licence : Does
        data object Close : Does
    }
}

/**
 * Whom there is room for when only [most] circles fit; the last one counts the others. An answer is never hidden: whoever
 * gives one takes the place of somebody who has not.
 */
internal fun List<Person>.thatFit(most: Int): List<Person> {
    if (size <= most) return this
    val shown = take(most - 1).toMutableList()
    for (person in drop(most - 1).filter { it.state.answers }) {
        val place = shown.indexOfLast { it.state != State.Reached && !it.state.answers }.takeIf { it >= 0 } ?: shown.indexOfLast { !it.state.answers }
        if (place >= 0) shown[place] = person
    }
    return shown
}

/**
 * What an open page tells about: the SOS that runs, later how that one has ended. One that was over before the page came
 * is no news, also while its last messages are still on their way: whoever opens the page then needs the button.
 */
internal class SosStory {
    private var shown: String? = null

    var end: SosRecord? = null

    /** Takes up the SOS as it is now. Null: none runs, or a silent one, which this page never shows. */
    fun running(now: SosRecord?): SosRecord? {
        if (now?.loud != true) return null
        if (now.over) {
            if (now.id == shown) end = now
            return null
        }
        shown = now.id
        end = null
        return now
    }

    /** The page opens to tell the end of this one. */
    fun tells(id: String) {
        shown = id
        end = null
    }

    /** Somebody opens the page once more. */
    fun forget() {
        shown = null
        end = null
    }
}

/** Makes the pages. The title is always the best news there is; what does not work is said as what happens instead. */
internal class SosPages(context: Context) {
    private val res = context.resources

    /** What a page needs to know besides the SOS. */
    class Around(
        val now: Moment,
        val setup: SosSetup,
        val members: List<SummaryMember>,
        val emergency: String,
        val online: Boolean,
        /** Airplane mode, without any other network. */
        val radioOff: Boolean = false,
        /** Messages the person has to send from the SMS app: first those that were not opened there yet. */
        val byHand: List<Sms> = emptyList(),
        /** The phone sends messages itself. */
        val direct: Boolean = true,
    )

    private fun s(id: Int, vararg values: Any): String = res.words(id, *values)

    private fun many(id: Int, count: Int): String = res.getQuantityString(id, count, count)

    /** Help is one press away. [early]: the person has let go too soon. */
    fun rest(around: Around, holdMs: Long, early: Boolean = false): SosPage {
        val people = meant(around)
        return SosPage(
            title = if (early) s(R.string.fb_alert_sos_longer) else many(R.plurals.fb_alert_sos_hold, ((holdMs + 500) / 1000).toInt()),
            line = when {
                people.isEmpty() -> s(R.string.fb_alert_sos_nobody_line)
                around.setup.members.isNotEmpty() -> s(R.string.fb_alert_sos_goes_to)
                around.direct -> many(R.plurals.fb_alert_sos_goes_by_text, people.size)
                else -> s(R.string.fb_alert_sos_goes_by_hand)
            },
            disc = Disc.Press(holdMs),
            people = people,
            buttons = listOf(Button(s(R.string.fb_alert_emergency_call, around.emergency), Style.Outline, Does.Emergency)),
        )
    }

    /** Whoever cannot hold a button, for example with a screen reader, is asked once. */
    fun ask(around: Around, holdMs: Long): SosPage = rest(around, holdMs).copy(
        title = s(R.string.fb_alert_sos_ask),
        buttons = listOf(
            Button(s(R.string.fb_alert_sos_start), Style.Red, Does.Start),
            Button(s(R.string.fb_alert_close), Style.Outline, Does.Close),
        ),
    )

    /** Nobody is signed in, so nobody can be told. */
    fun nobody(emergency: String) = SosPage(
        s(R.string.fb_alert_nobody_told), s(R.string.fb_alert_nobody_told_line), Disc.Number(emergency),
        buttons = listOf(Button(s(R.string.fb_alert_close), Style.Outline, Does.Close)),
    )

    /** Fambrella is off on this phone, so an SOS would reach nobody. */
    fun off(emergency: String) = SosPage(
        s(R.string.fb_alert_off_title), s(R.string.fb_alert_off_line, emergency), Disc.Number(emergency),
        buttons = listOf(
            Button(s(R.string.fb_alert_off_again), Style.Outline, Does.Licence),
            Button(s(R.string.fb_alert_close), Style.Outline, Does.Close),
        ),
    )

    /** Who knows by now. */
    fun running(r: SosRecord, around: Around): SosPage {
        val people = people(r, around)
        val (title, line) = news(r, people, around)
        val byHand = around.byHand.firstOrNull()
        return SosPage(
            title, line,
            Disc.Runs(around.now.elapsedMs - (around.now.wallMs - r.askedAt.toEpochMilli()).coerceAtLeast(0)),
            people, if (byHand != null && byHand.opened > 0) s(R.string.fb_alert_sos_text_again) else note(r, people),
            listOfNotNull(
                byHand?.let { Button(s(R.string.fb_alert_sos_text_person, it.name.ifBlank { it.phone }), Style.Filled, Does.Text(it.key)) },
                Button(s(R.string.fb_alert_emergency_call, around.emergency), Style.Red, Does.Emergency),
                Button(s(R.string.fb_alert_safe), Style.Outline, Does.Safe),
            ),
        )
    }

    /** The best news, and what is still worth knowing. */
    private fun news(r: SosRecord, people: List<Person>, around: Around): Pair<String, String?> {
        val coming = people.filter { it.state == State.Coming }
        val seen = people.filter { it.state == State.Seen || it.state == State.Coming }
        val seenLine = if (seen.size == 1) s(R.string.fb_alert_sos_seen_one, seen[0].face.name) else many(R.plurals.fb_alert_sos_seen_many, seen.size)
        val ringing = people.filter { it.state == State.Reached }
        val family = around.setup.members.map { it.memberId }.toSet()
        val offline = s(R.string.fb_alert_sos_offline).takeIf { !around.online }
        val alarms = r.sms.filter { it.what != Sms.What.Clear }
        return when {
            coming.size == 1 -> s(R.string.fb_alert_sos_coming_one, coming[0].face.name) to (coming[0].setOff ?: seenLine.takeIf { seen.size > 1 })
            coming.isNotEmpty() -> many(R.plurals.fb_alert_sos_coming_many, coming.size) to seenLine.takeIf { seen.size > coming.size }
            seen.isNotEmpty() -> seenLine to null
            // The first phone that rings is not the whole family yet, unless there is nobody else in it.
            ringing.size == 1 && people.count { it.key in family } > 1 -> s(R.string.fb_alert_sos_one_rings, ringing[0].face.name) to null
            SosPlan.someoneKnows(r) -> s(R.string.fb_alert_sos_reached) to null
            around.byHand.isNotEmpty() -> s(R.string.fb_alert_text_ready) to offline
            SosPlan.nobodyKnows(r, around.now) && !around.radioOff ->
                s(R.string.fb_alert_sos_nobody) to s(R.string.fb_alert_sos_nobody_line)
            around.radioOff && SosPlan.smsTo(r).isEmpty() -> s(R.string.fb_alert_sos_airplane) to s(R.string.fb_alert_sos_airplane_line)
            alarms.any { it.state == Sms.State.Sending || it.state == Sms.State.Waiting } -> s(R.string.fb_alert_sos_texting) to offline
            SosPlan.smsTo(r).isNotEmpty() -> s(R.string.fb_alert_sos_texted) to offline
            else -> s(R.string.fb_alert_sos_sending) to offline
        }
    }

    private fun note(r: SosRecord, people: List<Person>): String? {
        val sent = SosPlan.smsTo(r).size
        val left = r.sms.count { it.what != Sms.What.Clear && (it.state == Sms.State.Waiting || it.state == Sms.State.Sending) }
        if (!SosPlan.someoneKnows(r)) return if (sent > 0 && left > 0) s(R.string.fb_alert_sos_progress, sent, left) else null
        val texted = people.filter { it.state == State.Texted }
        val unreached = people.filter { it.state == State.Unreached }
        return when {
            texted.size == 1 -> s(R.string.fb_alert_sos_texted_person, texted[0].face.name)
            unreached.size == 1 -> s(R.string.fb_alert_sos_unreached_person, unreached[0].face.name)
            else -> null
        }
    }

    /**
     * It is over. Whoever has pressed "I'm safe" may still say that it was a mistake, and tells those by hand who may have
     * a message by hand. The family hears it from the server, if there is anybody in it and the server knew of the SOS.
     */
    fun over(r: SosRecord, around: Around): SosPage {
        val ending = r.ending
        val sent = SosPlan.smsTo(r).isNotEmpty()
        val anybody = r.accepted != null || sent || r.sms.any { it.what == Sms.What.Clear || it.opened > 0 }
        val family = around.setup.members.isNotEmpty() && !r.alone && (r.accepted != null || sent)
        val (title, line) = when {
            !anybody -> s(R.string.fb_alert_sos_over) to s(R.string.fb_alert_nobody_told)
            ending == null || !ending.confirmed || !family -> s(R.string.fb_alert_sos_over) to null
            !around.online -> s(R.string.fb_alert_sos_over) to s(R.string.fb_alert_waits_for_connection)
            ending.reason == SosEnd.Mistake -> s(R.string.fb_alert_sos_over_mistake) to null
            else -> s(R.string.fb_alert_sos_over_safe) to null
        }
        val undo = Button(s(R.string.fb_alert_mistake), Style.Outline, Does.Mistake)
            .takeIf { anybody && ending?.confirmed == true && ending.reason == SosEnd.Safe }
        // In the order of the list, so that no button moves away under the finger. Whoever was opened makes room for the others.
        val byHand = around.byHand.filter { it.what == Sms.What.Clear }.take(MOST_BY_HAND).sortedBy { sms -> r.sms.indexOfFirst { it.key == sms.key } }
        val tell = byHand.map { Button(s(R.string.fb_alert_sos_tell_person, it.name.ifBlank { it.phone }), Style.Filled, Does.Text(it.key)) }
        return SosPage(
            title, line, Disc.Done,
            note = s(R.string.fb_alert_sos_text_again).takeIf { byHand.any { it.opened > 0 } },
            buttons = tell + listOfNotNull(undo, Button(s(R.string.fb_alert_close), if (tell.isEmpty()) Style.Filled else Style.Outline, Does.Close)),
        )
    }

    /** The state of somebody in words, for whoever touches the face. */
    fun told(person: Person): String {
        val state = when (person.state) {
            State.Meant -> return person.face.name
            State.Sending -> R.string.fb_alert_state_sending
            State.Reached -> R.string.fb_alert_state_reached
            State.Seen -> R.string.fb_alert_state_seen
            State.Coming -> R.string.fb_alert_state_coming
            State.Texted -> R.string.fb_alert_state_texted
            State.Unreached -> R.string.fb_alert_state_unreached
        }
        return listOfNotNull("${res.isolated(person.face.name)}: ${s(state)}", person.setOff).joinToString(" · ")
    }

    /** The family; without one, those outside of it who get a message. */
    private fun meant(around: Around): List<Person> {
        val family = around.setup.members.map { Person(it.memberId, around.face(it.memberId, it.name), State.Meant, it.phone) }
        return family.ifEmpty { around.setup.loudRecipients.map { Person(Phones.key(it.phone), around.face(null, it.name), State.Meant, it.phone) } }
    }

    private fun people(r: SosRecord, around: Around): List<Person> {
        val texted = SosPlan.smsTo(r).map(Phones::key).toSet()
        return SosView.people(r, around.setup).map { person ->
            val known = r.people.firstOrNull { it.memberId == person.memberId }
            val sms = r.sms.firstOrNull { sms ->
                if (person.memberId == null) sms.name == person.name || sms.phone == person.name else sms.memberId == person.memberId
            }
            val phone = known?.phone ?: around.setup.members.firstOrNull { it.memberId == person.memberId }?.phone ?: sms?.phone
            val state = when (person.reach) {
                Reach.Coming -> State.Coming
                Reach.Seen -> State.Seen
                Reach.Reached -> State.Reached
                Reach.Sms, Reach.Unreached -> when {
                    phone != null && Phones.key(phone) in texted -> State.Texted
                    known?.reach == Reach.Unreached -> State.Unreached
                    else -> State.Sending
                }
            }
            Person(person.memberId ?: person.name, around.face(person.memberId, person.name), state, phone, setOff(known?.comingAt, around.now))
        }
    }

    /** Whoever is in danger must not take an old "coming" for a new one. */
    private fun setOff(at: Instant?, now: Moment): String? {
        at ?: return null
        return if (now.wallMs - at.toEpochMilli() < NEWS_MS) null else s(R.string.fb_alert_sos_set_off, res.ago(at, now))
    }

    private fun Around.face(memberId: String?, name: String): Face =
        members.firstOrNull { it.memberId == memberId }?.face ?: Face(name, name.hashCode(), null)

    private companion object {
        /** So long it is as if it had been said just now. */
        const val NEWS_MS = 120_000L

        /** So many can be told by hand on one page. */
        const val MOST_BY_HAND = 3
    }
}
