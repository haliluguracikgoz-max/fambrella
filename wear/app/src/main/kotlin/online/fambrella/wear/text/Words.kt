package online.fambrella.wear.text

import android.content.Context
import android.content.res.Configuration
import android.content.res.Resources
import android.icu.text.ListFormatter
import android.view.ContextThemeWrapper
import java.util.Locale
import online.fambrella.watchlink.Battery
import online.fambrella.watchlink.Member
import online.fambrella.watchlink.MemberState
import online.fambrella.watchlink.Reach
import online.fambrella.watchlink.toMillis
import online.fambrella.wear.R
import online.fambrella.wear.core.Alert
import online.fambrella.wear.core.AlertKind
import online.fambrella.wear.core.Emergency
import online.fambrella.wear.core.Notice
import online.fambrella.wear.core.NoticeKind
import online.fambrella.wear.core.Phone
import online.fambrella.wear.core.Problem
import online.fambrella.wear.core.SosStage
import online.fambrella.wear.core.Span
import online.fambrella.wear.core.WatchState
import online.fambrella.wear.core.familyStatus
import online.fambrella.wear.core.span
import online.fambrella.wear.core.stage

/**
 * This context, speaking [lang]: the language is chosen on the phone and can differ from the one of the watch.
 * Without a language yet, the one of the watch stays. Arabic is written with Western digits, like on the phone.
 */
fun Context.inLanguage(lang: String?): Context {
    if (lang == null) return this
    val locale = Locale.forLanguageTag(if (lang == "ar") "ar-u-nu-latn" else lang)
    return ContextThemeWrapper(this, theme).apply {
        applyOverrideConfiguration(Configuration().apply { setLocale(locale) })
    }
}

/** Keeps the direction of a name to itself, so that "Ayşe" can stand in an Arabic sentence and "ليلى" in a Turkish one. */
fun isolate(name: String): String = "\u2068$name\u2069"

// ---- the family ----

/** What is wrong, or null when nothing is. A silent SOS is never in here: to the eye that person's day goes on as before. */
fun Resources.trouble(member: Member): String? =
    when (member.state) {
        MemberState.SOS -> getString(R.string.state_sos)
        MemberState.UNREACHABLE -> getString(R.string.state_unreachable)
        MemberState.OFF -> getString(R.string.state_phone_off)
        MemberState.LOW_BATTERY -> getString(R.string.state_low_battery)
        MemberState.OK, MemberState.HIDDEN, MemberState.PAUSED, MemberState.UNKNOWN -> null
    }

/** "Ev, 2 saattir", or what else is known: Fambrella, protection or location off, the place alone, when last heard. */
fun Resources.whereabouts(member: Member, now: Long): String? {
    val place = member.placeName
    val since = member.since?.toMillis()
    return when {
        // Why it is off is nobody else's business.
        member.state == MemberState.PAUSED -> getString(if (member.off) R.string.closed_title else R.string.state_paused)
        member.state == MemberState.HIDDEN -> getString(R.string.state_hidden)
        place != null && since != null -> getString(R.string.place_since, isolate(place), since(span(since, now)))
        place != null -> place
        else -> seen(member, now)
    }
}

fun Resources.seen(member: Member, now: Long): String? =
    member.lastSeenAt?.toMillis()?.let {
        counted(span(it, now), R.string.seen_now, R.plurals.seen_minutes, R.plurals.seen_hours, R.plurals.seen_days)
    }

private fun Resources.since(span: Span): String =
    counted(span, R.string.since_now, R.plurals.since_minutes, R.plurals.since_hours, R.plurals.since_days)

fun Resources.age(since: Long, now: Long): String =
    counted(span(since, now), R.string.age_now, R.plurals.age_minutes, R.plurals.age_hours, R.plurals.age_days)

private fun Resources.counted(span: Span, now: Int, minutes: Int, hours: Int, days: Int): String =
    when (span.unit) {
        Span.Unit.NOW -> getString(now)
        Span.Unit.MINUTES -> getQuantityString(minutes, span.count, span.count)
        Span.Unit.HOURS -> getQuantityString(hours, span.count, span.count)
        Span.Unit.DAYS -> getQuantityString(days, span.count, span.count)
    }

fun Resources.percent(battery: Battery): String = getString(R.string.percent, battery.pct)

fun Resources.spoken(battery: Battery): String =
    getString(if (battery.charging) R.string.battery_charging_spoken else R.string.battery_spoken, battery.pct)

/** A line for the tile and the watch face: "Herkes iyi", "Can: Telefon kapalı", "Aile". [name] can make a name shorter. */
fun Resources.headline(state: WatchState, name: (String) -> String = { it }): String {
    val concern = state.concern
    // The alarms of others arrive also where nothing else is known of them.
    val family = state.family
        ?: return if (concern != null) line(concern, name) else getString(if (state.off) R.string.closed_title else R.string.app_name)
    val status = family.familyStatus()
    val worst = status.attention.firstOrNull()
    return when {
        // The alert is ahead of the family's data, but there an SOS outweighs everything.
        concern != null && worst?.state != MemberState.SOS -> line(concern, name)
        worst != null -> getString(R.string.person_state, isolate(name(worst.name)), trouble(worst).orEmpty())
        status.allFine -> getString(R.string.everyone_fine)
        else -> getString(R.string.family)
    }
}

/** An open alert in one line: "Ayşe: SOS", or its title where that says it all. */
fun Resources.line(alert: Alert, name: (String) -> String = { it }): String {
    val state = when (alert.kind) {
        AlertKind.SOS -> if (alert.silent) R.string.state_sos_silent else R.string.state_sos
        AlertKind.SOS_CLOSED -> R.string.done_sos_over
        else -> null
    }
    val who = alert.name
    return if (state != null && who != null) getString(R.string.person_state, isolate(name(who)), getString(state)) else title(alert)
}

// ---- the wearer's own SOS ----

fun Resources.title(emergency: Emergency, phone: Phone): String =
    getString(
        when (emergency.stage(phone)) {
            SosStage.WAITING_FOR_PHONE, SosStage.NO_ANSWER, SosStage.REFUSED -> R.string.sos_waiting
            SosStage.SENDING -> R.string.sos_sending
            SosStage.SENT -> R.string.sos_sent
            SosStage.SMS -> R.string.sos_sms
        },
    )

/** One plain sentence below the title, or null when the list of people says it all. */
fun Resources.body(emergency: Emergency, phone: Phone): String? =
    when (emergency.stage(phone)) {
        SosStage.WAITING_FOR_PHONE -> getString(R.string.sos_waiting_body)
        SosStage.NO_ANSWER -> getString(R.string.sos_no_answer_body)
        SosStage.REFUSED -> emergency.refusal?.ifBlank { null } ?: getString(R.string.sos_refused_body)
        SosStage.SENDING -> null
        SosStage.SENT, SosStage.SMS -> getString(R.string.sos_nobody_yet).takeIf { emergency.people.isEmpty() }
    }

/** How far it got with one person. */
fun Resources.reach(reach: Reach): String =
    getString(
        when (reach) {
            Reach.COMING -> R.string.reach_coming
            Reach.SEEN -> R.string.reach_seen
            Reach.REACHED -> R.string.reach_reached
            Reach.SMS -> R.string.reach_sms
            Reach.UNREACHED -> R.string.reach_unreached
        },
    )

// ---- alerts ----

/** The server's words where it has any. */
fun Resources.title(alert: Alert): String {
    val name = isolate(alert.name.orEmpty())
    return when (alert.kind) {
        AlertKind.SIREN -> alert.title ?: getString(R.string.alert_siren, name)
        AlertKind.SOS ->
            // What not to do comes before who it is: a ringing phone could give away somebody who hides.
            if (alert.silent) getString(R.string.alert_silent_title)
            else alert.title ?: getString(R.string.alert_sos, name)
        AlertKind.HELP -> alert.title.orEmpty()
        AlertKind.TIMER -> alert.title ?: getString(R.string.alert_timer)
        AlertKind.CHECKIN, AlertKind.CHECKIN_LOUD -> alert.title ?: getString(R.string.are_you_ok)
        AlertKind.SOS_CLOSED -> alert.title?.takeUnless { alert.confirmed } ?: getString(R.string.done_sos_over)
        AlertKind.SOS_OVER -> alert.title ?: getString(R.string.alert_safe, name)
    }
}

/** Who and why, below the title. */
fun Resources.body(alert: Alert): String? {
    val name = alert.name?.let(::isolate)
    return when (alert.kind) {
        AlertKind.SOS ->
            if (alert.silent) listOfNotNull(alert.body ?: getString(R.string.alert_sos_silent, name.orEmpty()), alert.place).joinToString("\n")
            else alert.body ?: alert.place
        AlertKind.TIMER -> when {
            // Now they have been told, and none of this is true any more.
            alert.due == null -> null
            !alert.body.isNullOrBlank() -> alert.body
            alert.people.isEmpty() -> getString(R.string.alert_timer_body)
            else -> getString(R.string.alert_timer_people, ListFormatter.getInstance(configuration.locales[0]).format(alert.people.map(::isolate)))
        }
        AlertKind.CHECKIN, AlertKind.CHECKIN_LOUD -> alert.body ?: name?.let { getString(R.string.alert_checkin, it) }
        // When all the watch knows is that the SOS is gone, the words are still those of its beginning.
        AlertKind.SOS_CLOSED -> if (alert.confirmed) name else alert.body
        AlertKind.SIREN, AlertKind.HELP, AlertKind.SOS_OVER -> alert.body
    }?.ifBlank { null }
}

/** Shorter than a [Notice]: it stands between a question and the buttons that answer it. */
fun Resources.text(problem: Problem): String =
    problem.message ?: getString(
        when (problem.kind) {
            NoticeKind.NO_PHONE -> R.string.phone_away
            NoticeKind.NO_ANSWER -> R.string.no_data_title
            else -> R.string.tile_failed
        },
    )

fun Resources.text(notice: Notice): String =
    notice.message ?: when (notice.kind) {
        NoticeKind.NO_SOS -> getString(R.string.no_sos, notice.number ?: "112")
        else -> getString(words(notice.kind))
    }

private fun words(kind: NoticeKind): Int =
    when (kind) {
        NoticeKind.OK_SENT -> R.string.done_ok
        NoticeKind.ASKED -> R.string.done_asked
        NoticeKind.HELP_SENT -> R.string.done_help
        NoticeKind.ANSWERED -> R.string.done_answered
        NoticeKind.COMING -> R.string.done_coming
        NoticeKind.OPENED -> R.string.done_opened
        NoticeKind.CALL_READY -> R.string.done_call
        NoticeKind.SOS_OVER -> R.string.done_sos_over
        NoticeKind.SOS_DROPPED -> R.string.done_sos_dropped
        NoticeKind.NO_PHONE -> R.string.fail_no_phone
        NoticeKind.NO_ANSWER -> R.string.fail_no_answer
        NoticeKind.FAILED, NoticeKind.NO_SOS -> R.string.fail
    }
