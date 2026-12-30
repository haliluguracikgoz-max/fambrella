package online.fambrella.alert.card

import android.content.Context
import android.icu.text.RelativeDateTimeFormatter
import android.icu.util.ULocale
import android.location.Location
import java.text.NumberFormat
import java.time.Duration
import java.time.Instant
import online.fambrella.alert.Moment
import online.fambrella.alert.R
import online.fambrella.alert.board.Alert
import online.fambrella.alert.board.Alert.Kind
import online.fambrella.alert.board.Alert.Phase
import online.fambrella.alert.board.Alert.Reply
import online.fambrella.alert.board.AlertBoard
import online.fambrella.alert.card.Card.Button
import online.fambrella.alert.card.Card.Button.Style
import online.fambrella.alert.card.Card.Head
import online.fambrella.alert.ui.isolated
import online.fambrella.alert.ui.words
import online.fambrella.core.Action
import online.fambrella.core.Face
import online.fambrella.core.LocPoint
import online.fambrella.core.SummaryMember
import online.fambrella.core.obj
import online.fambrella.core.text
import online.fambrella.core.texts
import online.fambrella.core.time

/** What a card needs to know besides its alert. */
internal class Around(
    val now: Moment,
    val emergency: String,
    val members: List<SummaryMember> = emptyList(),
    /** Where this phone is, for the distance. */
    val place: LocPoint? = null,
)

/** Makes the cards. Texts come from the server where it has any; the phone knows better how much time has passed. */
internal class Cards(context: Context) {
    private val res = context.resources
    private val locale = context.resources.configuration.locales[0]

    private fun s(id: Int, vararg values: Any): String = res.words(id, *values)

    /** The card at the front of the board. */
    fun top(board: AlertBoard, around: Around): Card? {
        val card = board.top?.let { of(it, around) } ?: return null
        val next = board.behind.firstOrNull() ?: return card
        val behind = of(next, around)
        val face = (behind.head as? Head.Person)?.face
        // The title of a silent SOS says what not to do, not who it is.
        val text = if (isSilent(next)) s(R.string.fb_alert_silent_line, next.data.text("name").orEmpty()) else behind.title
        return card.copy(behind = Card.Behind(next.key, face, text, board.behind.size - 1))
    }

    fun of(alert: Alert, around: Around): Card {
        val answer = alert.answer?.takeIf { it.id != Alert.COMING } ?: return asked(alert, around)
        return answered(asked(alert, around), alert, answer, around)
    }

    private fun asked(alert: Alert, around: Around): Card = when (alert.kind) {
        Kind.Crash -> crash(alert, around)
        Kind.Sos -> if (isSilent(alert)) silent(alert, around) else sos(alert, around)
        Kind.Timer -> timer(alert, around)
        Kind.Help -> help(alert, around)
        Kind.Due -> due(alert, around)
        Kind.Siren -> siren(alert, around)
        Kind.Question -> question(alert)
    }

    private fun isSilent(alert: Alert) = alert.kind == Kind.Sos && alert.data.text("kind") == "silent"

    private fun crash(alert: Alert, around: Around) = Card(
        alert.key, danger = true, Head.Ring(alert.endMs(around.now), alert.ringMs), s(R.string.fb_alert_crash_question),
        s(if (alert.drill) R.string.fb_alert_crash_drill else R.string.fb_alert_crash_line),
        buttons = listOf(
            Button(s(R.string.fb_alert_ok), Style.Filled, Press.AllWell),
            Button(s(R.string.fb_alert_get_help), Style.Red, Press.GetHelp),
        ),
    )

    private fun sos(alert: Alert, around: Around): Card {
        val name = alert.data.text("name").orEmpty()
        val phone = alert.data.text("phone")
        val coming = alert.data.text("comingToken").takeIf { alert.answer == null }
        val reply = alert.answer?.reply
        return Card(
            alert.key, danger = true, Head.Person(face(alert, name)),
            alert.message?.notify?.title ?: s(R.string.fb_alert_sos_title, name),
            when (reply) {
                null -> whereAndWhen(alert, around)
                Reply.Delivered -> s(R.string.fb_alert_coming_told)
                else -> became(reply)
            },
            buttons = listOfNotNull(
                if (coming == null) alert.link?.let { Button(s(R.string.fb_alert_open_map), Style.Filled, Press.Open(it)) }
                else Button(s(R.string.fb_alert_coming), Style.Filled, Press.Answer(coming, Alert.COMING)),
                phone?.let { Button(s(R.string.fb_alert_call), Style.Outline, Press.Call(it), phone = true) },
                emergency(around),
            ),
        )
    }

    /** What not to do comes before who it is: a ringing phone can betray somebody who hides. */
    private fun silent(alert: Alert, around: Around): Card {
        val name = alert.data.text("name").orEmpty()
        val notify = alert.message?.notify
        return Card(
            alert.key, danger = true, Head.Person(face(alert, name)), notify?.title ?: s(R.string.fb_alert_silent_title),
            notify?.body?.ifBlank { null } ?: s(R.string.fb_alert_silent_line, name),
            buttons = listOfNotNull(
                alert.link?.let { Button(s(R.string.fb_alert_show_place), Style.Filled, Press.Open(it)) },
                emergency(around),
            ),
        )
    }

    private fun timer(alert: Alert, around: Around): Card {
        val place = alert.link?.let { Button(s(R.string.fb_alert_show_place), Style.Outline, Press.Open(it)) }
        return plain(alert, listOfNotNull(place), listOf(emergency(around)))
    }

    private fun help(alert: Alert, around: Around): Card {
        // Without a button of its own it leads to where it wants to go.
        val open = alert.link?.takeIf { alert.message?.notify?.actions.isNullOrEmpty() }
            ?.let { Button(s(R.string.fb_alert_open), Style.Filled, Press.Open(it)) }
        return plain(alert, listOfNotNull(open), listOf(emergency(around)))
    }

    private fun due(alert: Alert, around: Around): Card {
        val left = alert.ringLeftMs(around.now) > 0
        val people = alert.data.texts("people").mapNotNull { id -> around.members.firstOrNull { it.memberId == id } }
        val token = alert.data.text("okToken")
        val answers = alert.answers().ifEmpty {
            listOfNotNull(token?.let { Button(s(R.string.fb_alert_ok), Style.Filled, Press.Answer(it, "ok")) })
        }
        return Card(
            alert.key, danger = false, if (left) Head.Clock(alert.endMs(around.now)) else Head.Umbrella, s(R.string.fb_alert_due_title),
            when {
                !left -> s(R.string.fb_alert_due_now)
                people.isEmpty() -> s(R.string.fb_alert_due_someone)
                else -> s(R.string.fb_alert_due_names, names(people.map { it.name }))
            },
            if (left) people.take(4).map { it.face } else emptyList(),
            answers,
        )
    }

    private fun siren(alert: Alert, around: Around): Card {
        val name = alert.data.text("fromName") ?: alert.message?.notify?.face?.name.orEmpty()
        val missed = alert.phase == Phase.Quiet
        return Card(
            alert.key, danger = false, Head.Person(face(alert, name)),
            if (missed) s(R.string.fb_alert_siren_missed, name) else alert.message?.notify?.title ?: s(R.string.fb_alert_siren_title, name),
            alert.data.text("message") ?: alert.message?.notify?.body?.ifBlank { null },
            buttons = listOfNotNull(
                alert.data.text("answerToken")?.let { Button(s(R.string.fb_alert_here), Style.Filled, Press.Answer(it, Alert.HERE)) },
            ),
        )
    }

    private fun question(alert: Alert): Card {
        val notify = alert.message?.notify
        return Card(
            alert.key, danger = false, notify?.face?.let(Head::Person) ?: Head.Umbrella, notify?.title.orEmpty(), notify?.body?.ifBlank { null },
            buttons = listOfNotNull(
                alert.data.text("okToken")?.let { Button(s(R.string.fb_alert_ok), Style.Filled, Press.Answer(it, "ok")) },
                alert.data.text("helpToken")?.let { Button(s(R.string.fb_alert_help), Style.Red, Press.Answer(it, Alert.HELP)) },
            ),
        )
    }

    /** Everything as the server has written it. */
    private fun plain(alert: Alert, more: List<Button>, last: List<Button>): Card {
        val notify = alert.message?.notify
        return Card(
            alert.key, danger = true, notify?.face?.let(Head::Person) ?: Head.Umbrella, notify?.title.orEmpty(), notify?.body?.ifBlank { null },
            buttons = alert.answers() + more + last,
        )
    }

    /** What became of the answer, and what the person may want to do next. */
    private fun answered(before: Card, alert: Alert, answer: Alert.Answer, around: Around): Card {
        val reply = answer.reply
        val delivered = reply == Reply.Delivered
        val close = Button(s(R.string.fb_alert_close), Style.Outline, Press.Close)
        val name = alert.data.text("fromName") ?: alert.message?.notify?.face?.name.orEmpty()
        val phone = around.members.firstOrNull { it.memberId == alert.message?.memberId }?.phone
        return before.copy(
            head = before.head.takeIf { it is Head.Person } ?: Head.Umbrella,
            title = if (delivered && answer.id == Alert.HERE) s(R.string.fb_alert_siren_answered, name) else became(reply),
            line = when {
                reply == Reply.Waiting -> s(R.string.fb_alert_waits_for_connection)
                delivered && answer.id == Alert.HELP -> s(R.string.fb_alert_sos_ask)
                else -> null
            },
            people = emptyList(),
            buttons = when {
                reply == Reply.Sending -> emptyList()
                delivered && answer.id == Alert.HELP ->
                    listOf(Button(s(R.string.fb_alert_sos_start), Style.Red, Press.StartSos), close)
                answer.id == Alert.HERE && phone != null ->
                    listOf(Button(s(R.string.fb_alert_call), Style.Filled, Press.Call(phone), phone = true), close)
                else -> listOf(close.copy(style = Style.Filled))
            },
        )
    }

    private fun became(reply: Reply): String = when (reply) {
        Reply.Sending -> s(R.string.fb_alert_state_sending)
        Reply.Delivered -> s(R.string.fb_alert_told)
        Reply.Waiting -> s(R.string.fb_alert_waiting)
        is Reply.Refused -> reply.message ?: s(R.string.fb_alert_not_told)
    }

    private fun emergency(around: Around) =
        Button(s(R.string.fb_alert_emergency_call, around.emergency), Style.Quiet, Press.Emergency)

    /** The buttons the server has given it, the first one filled. */
    private fun Alert.answers(): List<Button> = message?.notify?.actions.orEmpty().mapIndexedNotNull { i, action ->
        val style = if (i == 0) Style.Filled else Style.Outline
        when (action) {
            is Action.Server -> Button(action.label, if (action.id == Alert.HELP) Style.Red else style, Press.Answer(action.token, action.id))
            is Action.Dial -> Button(action.label, style, Press.Call(action.phone), phone = true)
            is Action.Link -> Button(action.label, style, Press.Open(action.link))
            // Whoever is asked something urgent cannot put it off.
            is Action.Snooze -> null
        }
    }

    private val Alert.link: String? get() = message?.notify?.link

    private fun Alert.endMs(now: Moment): Long = now.elapsedMs + ringLeftMs(now)

    private fun face(alert: Alert, name: String): Face = alert.message?.notify?.face ?: Face(name, 0, null)

    /** "Okul · 2 dakika önce", or how far away it is when the place has no name. */
    private fun whereAndWhen(alert: Alert, around: Around): String {
        val point = LocPoint.parse(alert.data.obj("point"))
        val where = alert.data.text("place")?.let(res::isolated) ?: distance(point, around)
        return listOfNotNull(where, alert.data.time("startedAt")?.let { ago(it, around.now) }).joinToString(" · ")
    }

    private fun distance(point: LocPoint?, around: Around): String? {
        val here = around.place?.takeIf { around.now.wallMs - it.at.toEpochMilli() < HERE_MS } ?: return null
        point ?: return null
        val metres = FloatArray(1).also { Location.distanceBetween(here.lat, here.lng, point.lat, point.lng, it) }[0]
        val number = NumberFormat.getInstance(if (locale.language == "ar") java.util.Locale.ENGLISH else locale)
        number.maximumFractionDigits = if (metres < 9950) 1 else 0
        return s(R.string.fb_alert_km_away, number.format(maxOf(metres, 100f) / 1000))
    }

    private fun ago(then: Instant, now: Moment): String {
        val minutes = Duration.ofMillis(now.wallMs - then.toEpochMilli()).toMinutes()
        if (minutes < 1) return s(R.string.fb_alert_now)
        val (count, unit) = if (minutes < 60) minutes to RelativeDateTimeFormatter.RelativeUnit.MINUTES else minutes / 60 to RelativeDateTimeFormatter.RelativeUnit.HOURS
        val format = RelativeDateTimeFormatter.getInstance(ULocale.forLocale(locale).let { if (locale.language == "ar") it.setKeywordValue("numbers", "latn") else it })
        return format.format(count.toDouble(), RelativeDateTimeFormatter.Direction.LAST, unit)
    }

    private fun names(names: List<String>): String =
        android.icu.text.ListFormatter.getInstance(locale).format(names.map(res::isolated))

    private companion object {
        /** A position of this phone older than this says nothing about the distance. */
        const val HERE_MS = 1_800_000L
    }
}
