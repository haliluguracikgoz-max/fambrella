package online.fambrella.wear.core

import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import online.fambrella.watchlink.Action
import online.fambrella.watchlink.ActionKind
import online.fambrella.watchlink.Answer
import online.fambrella.watchlink.CheckinAskData
import online.fambrella.watchlink.EndReason
import online.fambrella.watchlink.Envelope
import online.fambrella.watchlink.MySos
import online.fambrella.watchlink.Ok
import online.fambrella.watchlink.Reach
import online.fambrella.watchlink.Refresh
import online.fambrella.watchlink.Result
import online.fambrella.watchlink.SirenAnswer
import online.fambrella.watchlink.SirenStartData
import online.fambrella.watchlink.SosEnd
import online.fambrella.watchlink.SosEndData
import online.fambrella.watchlink.SosKind
import online.fambrella.watchlink.SosStart
import online.fambrella.watchlink.SosStartData
import online.fambrella.watchlink.SosState
import online.fambrella.watchlink.Summary
import online.fambrella.watchlink.TimerDueData
import online.fambrella.watchlink.WatchLink
import online.fambrella.watchlink.helpSosId
import online.fambrella.watchlink.toIso
import online.fambrella.watchlink.toMillis

/** How long the watch waits for `/result`. */
const val ANSWER_WITHIN = 8_000L

private const val NOTICE_SHORT = 2_500L
const val NOTICE_LONG = 8_000L
private const val SOS_OVER_SHOWN = 20_000L
private const val REMEMBERED = 80

/** Nobody is helped by a call for help from yesterday. */
private const val SOS_WAITS_AT_MOST = 24 * 3_600_000L

/** After this time the server ends every SOS, and the alarm of every safety timer. */
private const val ALARM_LASTS_AT_MOST = 12 * 3_600_000L

/** A summary can have been on its way already when the phone took an SOS over. After this time that is no excuse. */
private const val SUMMARY_KNOWS_AFTER = 60_000L

/**
 * The rules of the watch: one state, one event, the next state and what has to be done.
 * No clock, no Android and no chance in here: [now] and [newId] come from outside.
 */
class Reducer(private val newId: () -> String) {

    fun step(state: WatchState, event: Event, now: Long): Step {
        val step = react(state.upTo(now), event, now)
        return step.copy(state = step.state.hushed())
    }

    private fun react(state: WatchState, event: Event, now: Long): Step =
        when (event) {
            is Event.PhoneChanged -> phoneChanged(state, event.phone, now)
            is Event.SummaryArrived -> summaryArrived(state, event.summary, now)
            Event.SummaryGone -> Step(state.copy(summary = null, alerts = emptyList()))
            is Event.ResultArrived -> resultArrived(state, event.result, now)
            is Event.AlertArrived -> alertArrived(state, event.envelope, now)
            // The end of an SOS is news of its own. It stays when the phone takes its alarm away.
            is Event.AlertEnded -> Step(state.copy(alerts = state.alerts.filterNot { it.key == event.tag && it.kind !in ENDS }))
            is Event.Sent -> sent(state, event.requestId, event.left, now)
            Event.Tick -> tick(state, now)
            Event.Refresh -> send(state, Ask.Refresh, now)
            Event.SayOk -> if (state.openEmergency == null && !state.off) send(state, Ask.SayOk, now) else Step(state)
            is Event.AskHowAreYou -> if (state.off) Step(state) else send(state, Ask.HowAreYou(event.memberId), now)
            is Event.AnswerQuestion ->
                state.question?.let { send(state, Ask.AnswerQuestion(it.checkinId, event.help), now) } ?: Step(state)
            is Event.AnswerAlert -> answerAlert(state, event, now)
            is Event.AlertSeen -> alertSeen(state, event.key, now)
            is Event.AlertPutAway -> Step(state.alerts.find { it.key == event.key }?.let { state.withAlert(it.calm(now)) } ?: state)
            is Event.CloseAlert -> Step(state.copy(alerts = state.alerts.filterNot { it.key == event.key }))
            is Event.Open -> send(state, Ask.Open(event.link), now)
            is Event.StartSos -> startSos(state, event.kind, now)
            is Event.EndSos -> endSos(state, event.reason, now)
            Event.NoticeRead -> Step(state.copy(notice = null))
        }

    /**
     * What has ended by itself. A sleeping watch does not notice when the time is up, so every event begins with a look at
     * the clock.
     */
    private fun WatchState.upTo(now: Long): WatchState {
        val (over, left) = alerts.partition { it.until <= now }
        // The others are told now. What the wearer answers still counts, only not in time.
        val open = left.map { if (it.due != null && it.due <= now) it.copy(due = null) else it }
        // A siren nobody answered may ring again, with the same envelope.
        val again = over.filter { it.kind == AlertKind.SIREN }.map { it.envelopeId }.toSet()
        val next = if (open == alerts) this else copy(alerts = open, handled = handled - again)
        // An SOS the phone has taken over ends by the phone's word. Should that never come, the watch must not stay deaf for
        // ever because of a silent one, nor red because of a loud one.
        val forgotten = emergency?.takeIf { it.acceptedAt != null && now - maxOf(it.startedAt, it.acceptedAt) > ALARM_LASTS_AT_MOST }
        return if (forgotten == null) next else next.copy(emergency = null).remember(forgotten)
    }

    /**
     * What must not show, whatever has happened. During the wearer's own silent SOS that is every alert, and during a loud
     * one every question, as in [WatchState.question]. And nobody is offered a way to ring somebody who hides: a safety timer
     * that runs out in the middle of a silent SOS brings such a button along.
     */
    private fun WatchState.hushed(): WatchState {
        if (alerts.isEmpty()) return this
        val left = alerts
            .filterNot { silentRunning || openEmergency != null && it.kind in QUESTIONS }
            .map { if (it.memberId in hiding) it.unringable() else it }
        return if (left == alerts) this else copy(alerts = left)
    }

    // ---- requests ----

    private fun send(state: WatchState, ask: Ask, now: Long): Step {
        // A second tap while the first is on its way changes nothing.
        if (state.requests.any { it.ask == ask }) return Step(state)
        val id = newId()
        val token = token(state, ask)
        val unasked = ask == Ask.Refresh || ask is Ask.MarkSeen
        // The moment of the touch. To the family it is a sign of life, so what the watch does by itself never has one.
        val touched = now.toIso()
        val message = when (ask) {
            Ask.Refresh -> post(WatchLink.REFRESH, id, Refresh(id))
            Ask.SayOk -> post(WatchLink.OK, id, Ok(id, touched))
            is Ask.HowAreYou -> post(WatchLink.ASK, id, online.fambrella.watchlink.Ask(id, ask.memberId, touched))
            is Ask.Open -> post(WatchLink.OPEN, id, online.fambrella.watchlink.Open(id, ask.link, touched))
            is Ask.AnswerQuestion, is Ask.AnswerAlert, is Ask.MarkSeen -> when {
                token == null -> return Step(state)
                ask.answersSiren(state) -> post(WatchLink.SIREN_ANSWER, id, SirenAnswer(id, token, touched))
                else -> post(WatchLink.ANSWER, id, Answer(id, token, touched.takeUnless { unasked }))
            }
        }
        val request = Request(
            id, ask, now + ANSWER_WITHIN,
            help = token.takeIf { ask.callsForHelp },
            question = state.question?.checkinId.takeIf { ask == Ask.SayOk },
        )
        return Step(
            state.copy(requests = state.requests + request, notice = if (unasked) state.notice else null),
            listOf(message),
        )
    }

    /** The one-time token that goes with an answer. */
    private fun token(state: WatchState, ask: Ask): String? {
        fun alert(key: String) = state.alerts.find { it.key == key }
        return when (ask) {
            is Ask.AnswerQuestion -> state.question?.run { if (ask.help) helpToken else okToken }
            is Ask.AnswerAlert -> alert(ask.key)?.run {
                if (ask.help) helpToken else if (ask.action != null) actions.find { it.id == ask.action }?.token else yesToken
            }
            is Ask.MarkSeen -> alert(ask.key)?.seenToken
            else -> null
        }
    }

    private fun Ask.answersSiren(state: WatchState) =
        this is Ask.AnswerAlert && state.alerts.any { it.key == key && it.kind == AlertKind.SIREN }

    /** The server marks a "Yardım lazım" among its own buttons with this id. */
    private val Ask.callsForHelp: Boolean
        get() = this is Ask.AnswerQuestion && help || this is Ask.AnswerAlert && (help || action == "help")

    private inline fun <reified T> post(path: String, id: String, body: T) =
        Effect.Send(id, path, WatchLink.json.encodeToString(body))

    private fun sent(state: WatchState, requestId: String, left: Boolean, now: Long): Step {
        state.emergency?.takeIf { it.requestId == requestId }?.let {
            return Step(state.copy(emergency = it.copy(inFlight = (it.inFlight - 1).coerceAtLeast(0), left = it.left || left)))
        }
        val request = state.requests.find { it.id == requestId }
        if (left || request == null) return Step(state)
        return failed(state, request, Problem(NoticeKind.NO_PHONE), now)
    }

    private fun resultArrived(state: WatchState, result: Result, now: Long): Step {
        state.emergency?.takeIf { it.requestId == result.requestId }?.let { emergency ->
            if (emergency.accepted) return Step(state)
            if (!result.ok && !state.sosWorks) return noSos(state.copy(emergency = null).remember(emergency), emergency.kind, now)
            if (!result.ok) return Step(state.copy(emergency = emergency.copy(refusal = result.message.orEmpty())))
            val taken = emergency.copy(acceptedAt = now, refusal = null, nextTry = null)
            // Another one was already running on the phone. The two are one emergency now, and the family answers to that one.
            val other = state.mySos?.takeIf { it.sosId != emergency.id } ?: return Step(state.copy(emergency = taken))
            return follow(state, taken.copy(id = other.sosId), other, now)
        }
        state.endings.find { it.requestId == result.requestId }?.let { ending ->
            if (!result.ok) return Step(state)
            val notice = Notice(NoticeKind.SOS_OVER, now)
            return Step(state.copy(endings = state.endings - ending, notice = notice), listOf(Effect.Buzz(Feel.DONE)))
        }
        val request = state.requests.find { it.id == result.requestId } ?: return Step(state)
        return if (result.ok) succeeded(state, request, result.message, now)
        else failed(state, request, Problem(NoticeKind.FAILED, result.message), now)
    }

    private fun succeeded(state: WatchState, request: Request, message: String?, now: Long): Step {
        val rest = state.copy(requests = state.requests - request)
        fun done(next: WatchState, kind: NoticeKind) =
            Step(next.copy(notice = Notice(kind, now, message)), listOf(Effect.Buzz(Feel.DONE)))
        return when (val ask = request.ask) {
            Ask.Refresh, is Ask.MarkSeen -> Step(rest)
            Ask.SayOk -> done(rest.answer(request.question), NoticeKind.OK_SENT)
            is Ask.HowAreYou -> done(rest, NoticeKind.ASKED)
            is Ask.AnswerQuestion ->
                done(rest.answer(ask.checkinId), if (ask.help) NoticeKind.HELP_SENT else NoticeKind.OK_SENT)
            is Ask.Open ->
                done(rest, if (ask.link.startsWith("tel:")) NoticeKind.CALL_READY else NoticeKind.OPENED)
            is Ask.AnswerAlert -> {
                // The end of an SOS takes the place of its alert. "Geliyorum" must not wipe that away.
                val alert = state.alerts.find { it.key == ask.key && it.kind !in ENDS } ?: return Step(rest)
                when (alert.kind) {
                    AlertKind.SOS ->
                        done(rest.withAlert(alert.copy(coming = true, note = message, problem = null)), NoticeKind.COMING)
                    AlertKind.CHECKIN, AlertKind.CHECKIN_LOUD ->
                        done(rest.answer(alert.subject), if (ask.help) NoticeKind.HELP_SENT else NoticeKind.OK_SENT)
                    else -> done(rest.copy(alerts = rest.alerts - alert), NoticeKind.ANSWERED)
                }
            }
        }
    }

    private fun failed(state: WatchState, request: Request, problem: Problem, now: Long): Step {
        val rest = state.copy(requests = state.requests - request)
        val ask = request.ask
        // The wearer did not ask for these, so there is nothing to report.
        if (ask == Ask.Refresh) return Step(rest)
        if (ask is Ask.MarkSeen) {
            val unseen = rest.alerts.find { it.key == ask.key } ?: return Step(rest)
            return Step(rest.withAlert(unseen.copy(seen = false)))
        }
        val alert = (ask as? Ask.AnswerAlert)?.let { a -> rest.alerts.find { it.key == a.key } }
        if (alert != null && alert.kind in ENDS) return Step(rest) // nobody needs to come any more
        // A call for help that got lost must not end in a word of regret: it becomes an SOS. Only while a silent one is
        // out, a loud one beside it would betray both.
        if (request.help != null && !state.silentRunning) {
            val question = (ask as? Ask.AnswerQuestion)?.checkinId ?: alert?.subject
            return startSos(rest.answer(question), SosKind.SOS, now, helpSosId(request.help))
        }
        val next =
            if (alert != null) rest.withAlert(alert.copy(problem = problem))
            else rest.copy(notice = Notice(problem.kind, now, problem.message))
        return Step(next, listOf(Effect.Buzz(Feel.FAILED)))
    }

    /** The question is answered: neither the home screen nor an alert may ask again. */
    private fun WatchState.answer(checkinId: String?): WatchState =
        if (checkinId == null) this
        else copy(
            answered = (answered + checkinId).distinct().takeLast(REMEMBERED),
            alerts = alerts.filterNot { it.subject == checkinId },
        )

    private fun WatchState.withAlert(alert: Alert): WatchState =
        copy(alerts = (alerts.filterNot { it.key == alert.key } + alert).sortedWith(urgency))

    /** The wrist may rest, whatever becomes of the alert. */
    private fun Alert.calm(now: Long): Alert = copy(buzzUntil = minOf(buzzUntil, now))

    // ---- the phone ----

    private fun phoneChanged(state: WatchState, phone: Phone, now: Long): Step {
        val next = state.copy(phone = phone)
        // The phone is back: whatever must not be lost goes out now.
        return if (phone == Phone.CONNECTED && state.phone != Phone.CONNECTED) deliver(next, now, force = true)
        else Step(next)
    }

    private fun summaryArrived(state: WatchState, summary: Summary, now: Long): Step {
        val next = state.copy(
            summary = summary,
            alerts = when {
                !summary.signedIn -> emptyList()
                // It says nothing about the family then, not even who calls. Only the phone itself still ends an alert.
                summary.off -> state.alerts
                else -> state.alerts.mapNotNull { it.checkedAgainst(summary) }.sortedWith(urgency)
            },
        )
        val refused = next.emergency?.takeIf { !next.sosWorks && !it.accepted && it.refusal != null }
        // The phone has said no, and now it says why: nobody is there to hear it. To go on trying would look like help on the way.
        if (refused != null) return noSos(next.copy(emergency = null).remember(refused), refused.kind, now)
        val mine = next.mySos
        val known = state.emergency
        return when {
            mine != null && known != null && known.id != mine.sosId && !known.accepted -> Step(next) // ours is still to be handed over
            mine != null -> follow(next, known?.takeIf { it.id == mine.sosId }, mine, now)
            known?.acceptedAt == null -> Step(next)
            // Signed out, perhaps from elsewhere, with nothing said about the SOS: "over" could be wrong, so nothing is claimed.
            !summary.signedIn -> Step(next.copy(emergency = null).remember(own(known.id)).keepSecret(known))
            known.confirmed -> sosOver(next, known, now)
            // The phone has not said how far it got, but the server already counts it among the running ones.
            summary.sos.any { it.sosId == known.id } -> Step(next.copy(emergency = known.copy(state = SosState.SENT)))
            now - known.acceptedAt > SUMMARY_KNOWS_AFTER -> sosOver(next, known, now)
            else -> Step(next)
        }
    }

    /** The running emergency of the wearer according to the phone, unless this watch knows better. */
    private val WatchState.mySos: MySos?
        get() = summary?.mySos?.takeUnless { it.sosId in handled || endings.any { ending -> ending.id == it.sosId } }

    /**
     * Null when the question was in an earlier summary and is gone from this one: it has been answered elsewhere. An alert the
     * summary has never mentioned stays as it is, because the alert travels faster than the summary.
     */
    private fun Alert.checkedAgainst(summary: Summary): Alert? {
        val there = when (kind) {
            AlertKind.CHECKIN, AlertKind.CHECKIN_LOUD -> summary.question?.checkinId == subject
            AlertKind.SOS, AlertKind.SOS_CLOSED -> summary.sos.any { it.sosId == subject }
            else -> return this
        }
        return when {
            kind == AlertKind.SOS_CLOSED -> if (there && confirmed) copy(kind = AlertKind.SOS) else this
            there -> copy(confirmed = true)
            !confirmed -> this
            // It is over, and nobody has said how. A card that simply went away would read like "safe".
            kind == AlertKind.SOS -> copy(kind = AlertKind.SOS_CLOSED, buzzUntil = at)
            else -> null
        }
    }

    private fun follow(state: WatchState, known: Emergency?, mine: MySos, now: Long): Step {
        // Loud beats silent: the wearer may just have turned one into the other.
        val kind = if (known != null && known.kind != SosKind.SILENT) known.kind else mine.kind
        val accepted = known == null || known.accepted || mine.kind == kind
        val next = Emergency(
            id = mine.sosId,
            kind = kind,
            startedAt = mine.startedAt.toMillis() ?: known?.startedAt ?: now,
            requestId = known?.requestId ?: newId(),
            left = true,
            acceptedAt = if (accepted) known?.acceptedAt ?: now else null,
            confirmed = accepted,
            state = mine.state,
            people = mine.people.sortedByDescending { it.state },
            tries = known?.tries ?: 0,
            nextTry = if (accepted) null else known.nextTry,
        )
        val followed = state.copy(emergency = next)
        if (kind == SosKind.SILENT) return Step(if (known?.kind == kind) followed else followed.quiet())
        val before = known?.people.orEmpty().associate { (it.memberId ?: it.name) to it.state }
        val goodNews = known != null && known.kind != SosKind.SILENT && next.people.any {
            it.state >= Reach.SEEN && it.state > (before[it.memberId ?: it.name] ?: Reach.UNREACHED)
        }
        return Step(followed, if (goodNews) listOf(Effect.Buzz(Feel.GOOD_NEWS)) else emptyList())
    }

    /** A silent SOS has begun. What is still on its way must not come back with a word or a shake. */
    private fun WatchState.quiet(): WatchState = copy(requests = emptyList(), notice = null)

    // ---- the wearer's own SOS ----

    private fun startSos(state: WatchState, kind: SosKind, now: Long, id: String = newId()): Step {
        val running = state.emergency
        if (running == null && !state.sosWorks) return noSos(state, kind, now)
        if (running == null || running.doubtful(kind, state.phone)) {
            // What the last summary said about the old one is no more certain than what the watch remembers.
            val summary = if (running == null) state.summary else state.summary?.copy(mySos = null)
            return begin(state.copy(summary = summary), Emergency(id = id, kind = kind, startedAt = now, requestId = newId()), now)
        }
        return when {
            // From silent to loud: the same emergency, sent again with the new kind.
            running.kind == SosKind.SILENT && kind != SosKind.SILENT -> begin(
                state,
                running.copy(
                    kind = kind, requestId = newId(), inFlight = 0, left = true, acceptedAt = null, confirmed = false, refusal = null, tries = 0,
                ),
                now,
            )
            running.refusal != null -> begin(state, running.copy(refusal = null), now)
            else -> Step(state)
        }
    }

    /**
     * It would reach nobody. Whoever counts on it has to know that and whom to call instead, also after a silent one: believing
     * that help is on the way is worse than a line on the glass. But only a loud one is felt.
     */
    private fun noSos(state: WatchState, kind: SosKind, now: Long): Step = Step(
        state.copy(notice = Notice(NoticeKind.NO_SOS, now, number = state.summary?.emergencyNumber)),
        if (kind == SosKind.SILENT) emptyList() else listOf(Effect.Buzz(Feel.FAILED)),
    )

    /**
     * Out of reach, the watch cannot know whether the SOS it remembers still runs: it may have been ended on the phone, and an
     * id that is known there starts nothing any more. So the new call gets an id of its own. Should the old one still run,
     * the phone takes both for one emergency. Two loud ones do not get here: the wearer sees the first one all the time.
     */
    private fun Emergency.doubtful(new: SosKind, phone: Phone): Boolean =
        accepted && phone != Phone.CONNECTED && (kind == SosKind.SILENT || new == SosKind.SILENT)

    private fun begin(state: WatchState, emergency: Emergency, now: Long): Step {
        val step = deliver(state.copy(emergency = emergency, notice = null), now, force = true)
        return if (emergency.kind == SosKind.SILENT) step.copy(state = step.state.quiet())
        else step.copy(effects = step.effects + Effect.Buzz(Feel.SOS_STARTED))
    }

    /** Only one that shows. A silent SOS ends on the phone, behind its lock: ending it here would need a sign of it. */
    private fun endSos(state: WatchState, reason: EndReason, now: Long): Step {
        val running = state.openEmergency ?: return Step(state)
        val rest = state.copy(emergency = null).remember(running)
        if (!running.left && running.inFlight == 0 && !running.accepted) {
            // It never left the watch, so there is nobody to tell.
            return Step(rest.copy(notice = Notice(NoticeKind.SOS_DROPPED, now)))
        }
        val ending = Ending(running.id, reason, newId(), at = now, nextTry = now)
        return deliver(rest.copy(endings = rest.endings + ending), now)
    }

    /** It ended without this watch: on the phone, or by an admin. */
    private fun sosOver(state: WatchState, own: Emergency, now: Long): Step {
        val rest = state.copy(emergency = null).remember(own)
        return if (own.kind == SosKind.SILENT) Step(rest)
        else Step(rest.copy(notice = Notice(NoticeKind.SOS_OVER, now)), listOf(Effect.Buzz(Feel.DONE)))
    }

    private fun WatchState.remember(id: String): WatchState =
        copy(handled = (handled + id).distinct().takeLast(REMEMBERED))

    /** An SOS of the wearer that is over. It does not come back. */
    private fun WatchState.remember(sos: Emergency): WatchState = remember(sos.id).keepSecret(sos)

    /** The news of its end can come much later, and must not tell what nobody was meant to notice. */
    private fun WatchState.keepSecret(sos: Emergency): WatchState =
        if (sos.kind == SosKind.SILENT) remember(silent(sos.id)) else this

    /** Hands over what the phone must have: the start and the end of an SOS, again and again until it answers. */
    private fun deliver(state: WatchState, now: Long, force: Boolean = false): Step {
        val effects = mutableListOf<Effect>()
        // Ends before beginnings: what begins while an older one still runs on the phone counts as part of that one.
        val endings = state.endings.map {
            if (!(force || it.nextTry <= now)) it
            else {
                effects += post(WatchLink.SOS_END, it.requestId, SosEnd(it.requestId, it.id, it.reason))
                it.copy(tries = it.tries + 1, nextTry = now + pause(it.tries))
            }
        }
        val emergency = state.emergency?.let {
            if (it.accepted || !(force || (it.nextTry ?: now) <= now)) it
            else {
                // Two messages can overtake each other or get lost one by one. So the new one names the old ones as well.
                val ended = state.endings.map { ending -> ending.id }.ifEmpty { null }
                effects += post(WatchLink.SOS_START, it.requestId, SosStart(it.requestId, it.id, it.kind, it.startedAt.toIso(), ended))
                it.copy(inFlight = it.inFlight + 1, tries = it.tries + 1, nextTry = now + pause(it.tries))
            }
        }
        return Step(state.copy(emergency = emergency, endings = endings), effects)
    }

    /** Quick at first, then patient enough to last until the phone has been charged. */
    private fun pause(tries: Int): Long =
        when {
            tries < 2 -> 4_000L
            tries < 5 -> 8_000L
            tries < 40 -> 20_000L
            else -> 5 * 60_000L
        }

    // ---- alerts ----

    private fun alertArrived(state: WatchState, envelope: Envelope, now: Long): Step {
        if (envelope.id in state.handled) return Step(state)
        val seen = state.remember(envelope.id)
        if (envelope.type == Envelope.SOS_END) return sosEnded(seen, envelope, now)
        if (envelope.isNearDanger) return Step(seen.without(envelope))
        // The phone forwards nothing that has run out, and it corrects its clock. This watch does not: in an emergency it must
        // not trust its own.
        if (!envelope.critical && envelope.isLate(now)) return Step(seen)
        val alert = envelope.toAlert(state.family, now) ?: return Step(seen)
        if (alert.subject != null && (alert.subject in state.answered || over(alert.subject) in state.handled)) return Step(seen)
        // The server rings again at whoever has not reacted. It just does not know yet that the wearer has. But another call
        // for help, or a silent one that has become loud, is news for everybody, and nobody counts on the earlier "Geliyorum".
        if (state.alerts.any { it.key == alert.key && it.coming && it.sosKind == alert.sosKind && it.alarm == alert.alarm }) return Step(seen)
        return Step(seen.withAlert(state.family?.let { alert.checkedAgainst(it) } ?: alert))
    }

    /** The danger may stand next to the wearer. Of this nothing ever shows on the wrist, only on the phone, once that is unlocked. */
    private val Envelope.isNearDanger: Boolean get() = (data["quiet"] as? JsonPrimitive)?.booleanOrNull == true

    /** A card from when the wearer was further away goes as well, without a word. And nothing offers to ring the one who hides. */
    private fun WatchState.without(envelope: Envelope): WatchState {
        val sosId = (envelope.data["sosId"] as? JsonPrimitive)?.contentOrNull
        return copy(
            alerts = alerts
                .filterNot { it.key == envelope.notify?.tag || sosId != null && it.subject == sosId }
                .map { if (sosId != null && it.memberId != null && it.memberId == envelope.memberId) it.unringable() else it },
        )
    }

    private fun Alert.unringable(): Alert = copy(phone = null, actions = actions.filterNot { it.kind == ActionKind.DIAL })

    private fun Envelope.isLate(now: Long) = (expiresAt?.toMillis() ?: Long.MAX_VALUE) < now

    /** When it stops being true. By the clock of this watch, so not before it had its time to ring. */
    private fun Envelope.ends(now: Long): Long = maxOf(expiresAt?.toMillis() ?: (now + ALARM_LASTS_AT_MOST), now + RINGS)

    /** It takes the place of the alert, or stands alone when the wearer had already closed that. */
    private fun sosEnded(state: WatchState, envelope: Envelope, now: Long): Step {
        val end = envelope.read<SosEndData>() ?: return Step(state)
        val me = state.family?.meId
        val running = state.emergency?.takeIf { it.id == end.sosId }
        // Should the call for help still be on its way, it comes too late.
        val told = state.remember(over(end.sosId))
        val over = if (running != null) sosOver(told, running, now) else Step(told)
        val own = running != null || end.sosId in state.handled || own(end.sosId) in state.handled ||
            envelope.memberId != null && envelope.memberId == me
        // Whoever has ended their own knows it, also in another family, where they have another member id.
        val known = end.endedBy != null && (end.endedBy == me || end.endedBy == envelope.memberId)
        // So the server lets a phone know that its own SOS is over when nobody is to read it, above all after a silent one.
        // A watch that was out of reach all the time does not know whose it was.
        val wordless = envelope.notify?.title == null
        // Neither during a silent one nor after it may anything show.
        val secret = running?.kind == SosKind.SILENT || silent(end.sosId) in state.handled || over.state.silentRunning
        if (own && known || secret) return over
        if (envelope.isNearDanger) return over.copy(state = over.state.without(envelope))
        val shown = state.alerts.find { it.subject == end.sosId && (it.kind == AlertKind.SOS || it.kind == AlertKind.SOS_CLOSED) }
        // Too late to be news, except for whoever still has the call for help before their eyes.
        val late = envelope.isLate(now)
        if ((late || wordless) && shown == null) return over
        // Only the person can say that they are safe.
        val safe = !own && end.reason in SAID && (end.endedBy ?: envelope.memberId) == envelope.memberId
        // When the alert has been closed, the summary still knows the number, and whether the SOS was a silent one.
        val kind = shown?.sosKind ?: state.family?.sos?.find { it.sosId == end.sosId }?.kind
        val number = shown?.phone ?: state.family?.members?.find { it.memberId == envelope.memberId }?.phone
        val quiet = shown?.quiet == true || envelope.notify?.sound == "none" || late
        val card =
            if (safe) envelope.card(AlertKind.SOS_OVER, now, now + SOS_OVER_SHOWN)
            else envelope.card(AlertKind.SOS_CLOSED, now, if (late) now + ALARM_LASTS_AT_MOST else envelope.ends(now))
        val alert = card.copy(
            key = shown?.key ?: card.key, name = card.name ?: shown?.name, subject = end.sosId, sosKind = kind, quiet = quiet, own = own,
            // Whoever has not said that they are safe can be rung, unless the SOS was a silent one, or may have been.
            phone = number.takeUnless { safe || own || kind == null || kind == SosKind.SILENT },
        )
        val feel = if (safe) Feel.GOOD_NEWS else Feel.FAILED
        return Step(over.state.copy(notice = null).withAlert(alert), if (quiet) emptyList() else listOf(Effect.Buzz(feel)))
    }

    /** What every alert takes from its envelope. */
    private fun Envelope.card(kind: AlertKind, now: Long, until: Long, buzz: Long = 0) = Alert(
        key = notify?.tag ?: id,
        envelopeId = id,
        kind = kind,
        at = minOf(at.toMillis() ?: now, now),
        until = until,
        buzzUntil = minOf(until, now + buzz),
        memberId = memberId,
        name = notify?.face?.name,
        colorIndex = notify?.face?.colorIndex ?: 0,
        title = notify?.title,
        body = notify?.body,
        link = notify?.link,
    )

    private fun Envelope.toAlert(family: Summary?, now: Long): Alert? =
        when (type) {
            Envelope.SIREN_START -> read<SirenStartData>()?.let {
                val rings = it.ringSec * 1000L
                card(AlertKind.SIREN, now, now + rings, rings)
                    .copy(name = it.fromName, body = it.message ?: notify?.body, yesToken = it.answerToken)
            }
            Envelope.SOS_START -> read<SosStartData>()?.let {
                card(AlertKind.SOS, now, ends(now), RINGS).copy(
                    name = it.name, subject = it.sosId, sosKind = it.kind, alarm = it.alertedAt, place = it.place,
                    // A ringing phone could betray somebody who hides.
                    phone = if (it.kind == SosKind.SILENT) null else it.phone,
                    yesToken = it.comingToken, seenToken = it.seenToken,
                )
            }
            Envelope.CHECKIN_ASK -> read<CheckinAskData>()?.let {
                val loud = it.level >= 2
                card(
                    if (loud) AlertKind.CHECKIN_LOUD else AlertKind.CHECKIN,
                    now, expiresAt?.toMillis() ?: (now + 30 * 60_000L), if (loud) 30_000L else 6_000L,
                ).copy(subject = it.checkinId, yesToken = it.okToken, helpToken = it.helpToken)
            }
            Envelope.TIMER_DUE -> read<TimerDueData>()?.let {
                val grace = maxOf(it.graceSec * 1000L, 10_000L)
                // It counts from when the timer ran out. But never less than ten seconds, and never more than there ever were.
                val due = ((at.toMillis() ?: now) + grace).coerceIn(now + 10_000L, now + grace)
                val people = it.people.mapNotNull { id -> family?.members?.find { member -> member.memberId == id }?.name }
                // It stays after that, without a shake: an "İyiyim" then calls off the alarm.
                val until = maxOf(due, minOf(ends(now), now + ALARM_LASTS_AT_MOST))
                card(AlertKind.TIMER, now, until, due - now).copy(
                    subject = it.timerId, yesToken = it.okToken, due = due, people = people,
                    // "15 dakika daha". For the other one the watch has a button of its own.
                    actions = notify?.actions.orEmpty().filter { action -> action.fitsAWatch && action.id != "ok" },
                )
            }
            // Whatever else is critical rings like an SOS. Its words and its buttons are those of the server.
            else -> if (!critical || notify?.title == null) null else {
                val actions = notify.actions.filter { it.fitsAWatch }
                val phone = (data["phone"] as? JsonPrimitive)?.contentOrNull
                card(AlertKind.HELP, now, ends(now), RINGS)
                    .copy(actions = actions, phone = phone.takeIf { actions.none { it.kind == ActionKind.DIAL } })
            }
        }

    private val Action.fitsAWatch: Boolean
        get() = when (kind) {
            ActionKind.SERVER -> token != null && input == null
            ActionKind.LINK -> link != null
            ActionKind.DIAL -> phone != null
            ActionKind.OTHER -> false
        }

    private fun answerAlert(state: WatchState, event: Event.AnswerAlert, now: Long): Step {
        val alert = state.alerts.find { it.key == event.key } ?: return Step(state)
        // Whoever answers has noticed: stop shaking the wrist, whatever becomes of the answer.
        val calm = state.withAlert(alert.calm(now).copy(problem = null))
        return send(calm, Ask.AnswerAlert(event.key, event.help, event.action), now)
    }

    private fun alertSeen(state: WatchState, key: String, now: Long): Step {
        val alert = state.alerts.find { it.key == key } ?: return Step(state)
        // These two want an answer. A sleeve that brushes the glass must not silence them.
        if (alert.kind == AlertKind.SIREN || alert.kind == AlertKind.TIMER) return Step(state)
        val calm = state.withAlert(alert.calm(now).copy(seen = true))
        return if (alert.seen || alert.seenToken == null) Step(calm) else send(calm, Ask.MarkSeen(key), now)
    }

    // ---- time ----

    private fun tick(state: WatchState, now: Long): Step {
        val (late, waiting) = state.requests.partition { it.deadline <= now }
        var next = state.copy(
            requests = waiting,
            notice = state.notice?.takeUnless { now >= it.readUntil },
            emergency = state.emergency?.takeUnless { !it.accepted && now - it.startedAt > SOS_WAITS_AT_MOST },
            endings = state.endings.filter { now - it.at <= SOS_WAITS_AT_MOST },
        )
        val effects = mutableListOf<Effect>()
        for (request in late) {
            val step = failed(next.copy(requests = next.requests + request), request, Problem(NoticeKind.NO_ANSWER), now)
            next = step.state
            effects += step.effects
        }
        val step = deliver(next, now)
        return Step(step.state, effects.distinct() + step.effects)
    }

    companion object {
        /** How long somebody's call for help shakes the wrist. */
        private const val RINGS = 60_000L

        private val QUESTIONS = setOf(AlertKind.CHECKIN, AlertKind.CHECKIN_LOUD, AlertKind.TIMER)
        private val ENDS = setOf(AlertKind.SOS_CLOSED, AlertKind.SOS_OVER)

        /** The reasons a person can give. All others come from somebody else. */
        private val SAID = setOf("safe", "mistake")

        // Marks beside the ids in [WatchState.handled].
        private fun over(sosId: String) = "over $sosId"
        private fun own(sosId: String) = "own $sosId"
        private fun silent(sosId: String) = "silent $sosId"

        /** Bad news, a sentence of the phone and whatever the wearer has to do next need time to read; a confirmation does not. */
        val Notice.readUntil: Long
            get() = at + if (told && kind != NoticeKind.HELP_SENT && kind != NoticeKind.CALL_READY) NOTICE_SHORT else NOTICE_LONG

        /** The next moment at which something happens by itself, or null when nothing is due. */
        fun nextWake(state: WatchState): Long? = listOfNotNull(
            nextDuty(state),
            state.requests.minOfOrNull { it.deadline },
            state.alerts.minOfOrNull { it.due ?: it.until },
            state.notice?.readUntil,
        ).minOrNull()

        /** The next moment at which something has to happen even if the app has been stopped by then. */
        fun nextDuty(state: WatchState): Long? = listOfNotNull(
            state.emergency?.takeUnless { it.accepted }?.nextTry,
            state.endings.minOfOrNull { it.nextTry },
            state.requests.filter { it.help != null }.minOfOrNull { it.deadline },
        ).minOrNull()
    }
}
