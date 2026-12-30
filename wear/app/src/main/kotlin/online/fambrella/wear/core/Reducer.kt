package online.fambrella.wear.core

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
import online.fambrella.watchlink.toIso
import online.fambrella.watchlink.toMillis

/** How long the watch waits for `/result`. */
const val ANSWER_WITHIN = 8_000L

private const val NOTICE_SHORT = 2_500L
private const val NOTICE_LONG = 8_000L
private const val SOS_OVER_SHOWN = 20_000L
private const val REMEMBERED = 40

/** Nobody is helped by a call for help from yesterday. */
private const val SOS_WAITS_AT_MOST = 24 * 3_600_000L

/**
 * The rules of the watch: one state, one event, the next state and what has to be done.
 * No clock, no Android and no chance in here: [now] and [newId] come from outside.
 */
class Reducer(private val newId: () -> String) {

    fun step(state: WatchState, event: Event, now: Long): Step =
        when (event) {
            is Event.PhoneChanged -> phoneChanged(state, event.phone, now)
            is Event.SummaryArrived -> summaryArrived(state, event.summary, now)
            is Event.ResultArrived -> resultArrived(state, event.result, now)
            is Event.AlertArrived -> alertArrived(state, event.envelope, now)
            is Event.AlertEnded ->
                Step(state.copy(alerts = state.alerts.filterNot { it.key == event.tag && it.kind != AlertKind.SOS_OVER }))
            is Event.Sent -> sent(state, event.requestId, event.left, now)
            Event.Tick -> tick(state, now)
            Event.Refresh -> send(state, Ask.Refresh, now)
            Event.SayOk -> send(state, Ask.SayOk, now)
            is Event.AskHowAreYou -> send(state, Ask.HowAreYou(event.memberId), now)
            is Event.AnswerQuestion ->
                state.question?.let { send(state, Ask.AnswerQuestion(it.checkinId, event.help), now) } ?: Step(state)
            is Event.AnswerAlert -> answerAlert(state, event, now)
            is Event.AlertSeen -> alertSeen(state, event.key, now)
            is Event.CloseAlert -> Step(state.copy(alerts = state.alerts.filterNot { it.key == event.key }))
            is Event.Open -> send(state, Ask.Open(event.link), now)
            is Event.StartSos -> startSos(state, event.kind, now)
            is Event.EndSos -> endSos(state, event.reason, now)
            Event.NoticeRead -> Step(state.copy(notice = null))
        }

    // ---- requests ----

    private fun send(state: WatchState, ask: Ask, now: Long): Step {
        // A second tap while the first is on its way changes nothing.
        if (state.requests.any { it.ask == ask }) return Step(state)
        val id = newId()
        val message = message(state, ask, id) ?: return Step(state)
        val request = Request(id, ask, now + ANSWER_WITHIN)
        val quiet = ask == Ask.Refresh || ask is Ask.MarkSeen
        return Step(
            state.copy(requests = state.requests + request, notice = if (quiet) state.notice else null),
            listOf(message),
        )
    }

    private fun message(state: WatchState, ask: Ask, id: String): Effect.Send? =
        when (ask) {
            Ask.Refresh -> post(WatchLink.REFRESH, id, Refresh(id))
            Ask.SayOk -> post(WatchLink.OK, id, Ok(id))
            is Ask.HowAreYou -> post(WatchLink.ASK, id, online.fambrella.watchlink.Ask(id, ask.memberId))
            is Ask.Open -> post(WatchLink.OPEN, id, online.fambrella.watchlink.Open(id, ask.link))
            is Ask.AnswerQuestion ->
                state.question?.let {
                    post(WatchLink.ANSWER, id, Answer(id, if (ask.help) it.helpToken else it.okToken))
                }
            is Ask.AnswerAlert -> {
                val alert = state.alerts.find { it.key == ask.key }
                val token = if (ask.help) alert?.helpToken else alert?.yesToken
                when {
                    alert == null || token == null -> null
                    alert.kind == AlertKind.SIREN -> post(WatchLink.SIREN_ANSWER, id, SirenAnswer(id, token))
                    else -> post(WatchLink.ANSWER, id, Answer(id, token))
                }
            }
            is Ask.MarkSeen ->
                state.alerts.find { it.key == ask.key }?.seenToken?.let { post(WatchLink.ANSWER, id, Answer(id, it)) }
        }

    private inline fun <reified T> post(path: String, id: String, body: T) =
        Effect.Send(id, path, WatchLink.json.encodeToString(body))

    private fun sent(state: WatchState, requestId: String, left: Boolean, now: Long): Step {
        state.emergency?.takeIf { it.requestId == requestId }?.let {
            return Step(state.copy(emergency = it.copy(inFlight = false, left = it.left || left)))
        }
        val request = state.requests.find { it.id == requestId }
        if (left || request == null) return Step(state)
        return failed(state, request, Problem(NoticeKind.NO_PHONE), now)
    }

    private fun resultArrived(state: WatchState, result: Result, now: Long): Step {
        state.emergency?.takeIf { it.requestId == result.requestId }?.let { emergency ->
            if (emergency.accepted) return Step(state)
            val next =
                if (result.ok) emergency.copy(accepted = true, refusal = null, nextTry = null)
                else emergency.copy(refusal = result.message.orEmpty())
            return Step(state.copy(emergency = next))
        }
        state.endings.find { it.requestId == result.requestId }?.let { ending ->
            return if (result.ok) ended(state, ending, now) else Step(state)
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
            Ask.SayOk -> done(rest.answer(state.question?.checkinId), NoticeKind.OK_SENT)
            is Ask.HowAreYou -> done(rest, NoticeKind.ASKED)
            is Ask.AnswerQuestion ->
                done(rest.answer(ask.checkinId), if (ask.help) NoticeKind.HELP_SENT else NoticeKind.OK_SENT)
            is Ask.Open ->
                done(rest, if (ask.link.startsWith("tel:")) NoticeKind.CALL_READY else NoticeKind.OPENED)
            is Ask.AnswerAlert -> {
                val alert = state.alerts.find { it.key == ask.key } ?: return Step(rest)
                when (alert.kind) {
                    AlertKind.SOS ->
                        done(rest.withAlert(alert.copy(coming = true, problem = null)), NoticeKind.COMING)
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
            alerts = if (summary.signedIn) state.alerts.mapNotNull { it.checkedAgainst(summary) } else emptyList(),
        )
        val mine = summary.mySos?.takeUnless { it.sosId in state.handled || state.endings.any { e -> e.id == it.sosId } }
        val known = state.emergency
        return when {
            mine == null && known?.confirmed == true -> sosOver(next, known, now)
            mine == null -> {
                // The phone has not said how far it got, but the server already counts it among the running ones.
                val counted = known != null && known.accepted && summary.sos.any { it.sosId == known.id }
                Step(if (counted) next.copy(emergency = known.copy(state = SosState.SENT)) else next)
            }
            known != null && known.id != mine.sosId && !known.accepted -> Step(next) // ours is still to be handed over
            else -> follow(next, known?.takeIf { it.id == mine.sosId }, mine, now)
        }
    }

    /**
     * Null when the reason of the alert was in an earlier summary and is gone from this one: it has been dealt with
     * elsewhere. An alert the summary has never mentioned stays, because the alert travels faster than the summary.
     */
    private fun Alert.checkedAgainst(summary: Summary): Alert? {
        val there = when (kind) {
            AlertKind.CHECKIN, AlertKind.CHECKIN_LOUD -> summary.question?.checkinId == subject
            AlertKind.SOS -> summary.sos.any { it.sosId == subject }
            else -> return this
        }
        return if (there) copy(confirmed = true) else takeUnless { confirmed }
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
            accepted = accepted,
            confirmed = true,
            state = mine.state,
            people = mine.people.sortedByDescending { it.state },
            tries = known?.tries ?: 0,
            nextTry = if (accepted) null else known.nextTry,
        )
        val before = known?.people.orEmpty().associate { it.name to it.state }
        val goodNews = known != null && next.people.any {
            it.state >= Reach.SEEN && it.state > (before[it.name] ?: Reach.UNREACHED)
        }
        val buzz = if (goodNews && kind != SosKind.SILENT) listOf(Effect.Buzz(Feel.GOOD_NEWS)) else emptyList()
        return Step(state.copy(emergency = next), buzz)
    }

    // ---- the wearer's own SOS ----

    private fun startSos(state: WatchState, kind: SosKind, now: Long): Step {
        val running = state.emergency
        val next = when {
            running == null -> Emergency(id = newId(), kind = kind, startedAt = now, requestId = newId())
            // From silent to loud: the same emergency, sent again with the new kind.
            running.kind == SosKind.SILENT && kind != SosKind.SILENT ->
                running.copy(kind = kind, requestId = newId(), left = true, accepted = false, refusal = null, tries = 0)
            running.refusal != null -> running.copy(refusal = null)
            else -> return Step(state)
        }
        val step = deliver(state.copy(emergency = next, notice = null), now, force = true)
        val muted = next.kind == SosKind.SILENT
        return if (muted) step.copy(state = step.state.copy(alerts = emptyList()))
        else step.copy(effects = step.effects + Effect.Buzz(Feel.SOS_STARTED))
    }

    private fun endSos(state: WatchState, reason: EndReason, now: Long): Step {
        val running = state.emergency ?: return Step(state)
        val rest = state.copy(emergency = null).remember(running.id)
        if (!running.left && !running.inFlight && !running.accepted) {
            // It never left the watch, so there is nobody to tell.
            return Step(rest.copy(notice = Notice(NoticeKind.SOS_DROPPED, now)))
        }
        val ending = Ending(running.id, reason, newId(), quiet = running.kind == SosKind.SILENT, at = now, nextTry = now)
        return deliver(rest.copy(endings = rest.endings + ending), now)
    }

    private fun ended(state: WatchState, ending: Ending, now: Long): Step {
        val notice = Notice(if (ending.quiet) NoticeKind.OK_SENT else NoticeKind.SOS_OVER, now)
        return Step(
            state.copy(endings = state.endings - ending, notice = notice),
            listOf(Effect.Buzz(Feel.DONE)),
        )
    }

    /** It ended without this watch: on the phone, or by an admin. */
    private fun sosOver(state: WatchState, own: Emergency, now: Long): Step {
        val rest = state.copy(emergency = null).remember(own.id)
        return if (own.kind == SosKind.SILENT) Step(rest)
        else Step(rest.copy(notice = Notice(NoticeKind.SOS_OVER, now)), listOf(Effect.Buzz(Feel.DONE)))
    }

    private fun WatchState.remember(id: String): WatchState =
        copy(handled = (handled + id).distinct().takeLast(REMEMBERED))

    /** Hands over what the phone must have: the start and the end of an SOS, again and again until it answers. */
    private fun deliver(state: WatchState, now: Long, force: Boolean = false): Step {
        val effects = mutableListOf<Effect>()
        val emergency = state.emergency?.let {
            if (it.accepted || !(force || (it.nextTry ?: now) <= now)) it
            else {
                effects += post(WatchLink.SOS_START, it.requestId, SosStart(it.requestId, it.id, it.kind, it.startedAt.toIso()))
                it.copy(inFlight = true, tries = it.tries + 1, nextTry = now + pause(it.tries))
            }
        }
        val endings = state.endings.map {
            if (!(force || it.nextTry <= now)) it
            else {
                effects += post(WatchLink.SOS_END, it.requestId, SosEnd(it.requestId, it.id, it.reason))
                it.copy(tries = it.tries + 1, nextTry = now + pause(it.tries))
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
        val ownSos = state.emergency?.takeIf { it.id == envelope.read<SosEndData>()?.sosId }
        if (envelope.type == Envelope.SOS_END && ownSos != null) return sosOver(seen, ownSos, now)
        // A silent SOS is running: nothing on this wrist may make a sound or light up.
        if (state.silentRunning) return Step(seen)
        if ((envelope.expiresAt?.toMillis() ?: Long.MAX_VALUE) < now) return Step(seen)
        if (envelope.type == Envelope.SOS_END) return sosEnded(seen, envelope, now)
        val alert = envelope.toAlert(now) ?: return Step(seen)
        if (alert.subject != null && alert.subject in state.answered) return Step(seen)
        return Step(seen.withAlert(alert))
    }

    /** Good news: it takes the place of the alert, or stands alone when the wearer had already closed that. */
    private fun sosEnded(state: WatchState, envelope: Envelope, now: Long): Step {
        val sosId = envelope.read<SosEndData>()?.sosId ?: return Step(state)
        val shown = state.alerts.find { it.kind == AlertKind.SOS && it.subject == sosId }
        val over = Alert(
            key = shown?.key ?: envelope.notify?.tag ?: envelope.id,
            envelopeId = envelope.id,
            kind = AlertKind.SOS_OVER,
            at = now,
            until = now + SOS_OVER_SHOWN,
            buzzUntil = now,
            memberId = envelope.memberId ?: shown?.memberId,
            name = envelope.notify?.face?.name ?: shown?.name,
            colorIndex = envelope.notify?.face?.colorIndex ?: shown?.colorIndex ?: 0,
            title = envelope.notify?.title,
            body = envelope.notify?.body,
            subject = sosId,
        )
        return Step(state.withAlert(over), listOf(Effect.Buzz(Feel.GOOD_NEWS)))
    }

    private fun Envelope.toAlert(now: Long): Alert? {
        val sentAt = at.toMillis() ?: now
        val ends = expiresAt?.toMillis()
        fun alert(kind: AlertKind, name: String?, until: Long, buzz: Long) = Alert(
            key = notify?.tag ?: id,
            envelopeId = id,
            kind = kind,
            at = sentAt,
            until = until,
            buzzUntil = minOf(until, now + buzz),
            memberId = memberId,
            name = name ?: notify?.face?.name,
            colorIndex = notify?.face?.colorIndex ?: 0,
            title = notify?.title,
            body = notify?.body,
            link = notify?.link,
        )
        return when (type) {
            Envelope.SIREN_START -> read<SirenStartData>()?.let {
                val rings = it.ringSec * 1000L
                alert(AlertKind.SIREN, it.fromName, now + rings, rings)
                    .copy(body = it.message ?: notify?.body, yesToken = it.answerToken)
            }
            Envelope.SOS_START -> read<SosStartData>()?.let {
                alert(AlertKind.SOS, it.name, ends ?: (now + 12 * 3_600_000L), 60_000L).copy(
                    subject = it.sosId, sosKind = it.kind, phone = it.phone,
                    yesToken = it.comingToken, seenToken = it.seenToken,
                )
            }
            Envelope.CHECKIN_ASK -> read<CheckinAskData>()?.let {
                val loud = it.level >= 2
                alert(
                    if (loud) AlertKind.CHECKIN_LOUD else AlertKind.CHECKIN,
                    null, ends ?: (now + 30 * 60_000L), if (loud) 30_000L else 6_000L,
                ).copy(subject = it.checkinId, yesToken = it.okToken, helpToken = it.helpToken)
            }
            Envelope.TIMER_DUE -> read<TimerDueData>()?.let {
                val until = maxOf(sentAt + it.graceSec * 1000L, now + 10_000L)
                alert(AlertKind.TIMER, null, until, until - now).copy(subject = it.timerId, yesToken = it.okToken)
            }
            else -> null
        }
    }

    private fun answerAlert(state: WatchState, event: Event.AnswerAlert, now: Long): Step {
        val alert = state.alerts.find { it.key == event.key } ?: return Step(state)
        // Whoever answers has noticed: stop shaking the wrist, whatever becomes of the answer.
        val calm = state.withAlert(alert.copy(buzzUntil = minOf(alert.buzzUntil, now), problem = null))
        return send(calm, Ask.AnswerAlert(event.key, event.help), now)
    }

    private fun alertSeen(state: WatchState, key: String, now: Long): Step {
        val alert = state.alerts.find { it.key == key } ?: return Step(state)
        val calm = state.withAlert(alert.copy(buzzUntil = minOf(alert.buzzUntil, now), seen = true))
        return if (alert.seen || alert.seenToken == null) Step(calm) else send(calm, Ask.MarkSeen(key), now)
    }

    // ---- time ----

    private fun tick(state: WatchState, now: Long): Step {
        val (late, waiting) = state.requests.partition { it.deadline <= now }
        val (over, running) = state.alerts.partition { it.until <= now }
        var next = state.copy(
            requests = waiting,
            alerts = running,
            // A siren nobody answered may ring again, with the same envelope.
            handled = state.handled - over.filter { it.kind == AlertKind.SIREN }.map { it.envelopeId }.toSet(),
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
        private val urgency = compareBy<Alert> { it.kind }.thenByDescending { it.at }

        /** Bad news and an offer need time to read; a confirmation does not. */
        val Notice.readUntil: Long get() = at + if (good && kind != NoticeKind.HELP_SENT) NOTICE_SHORT else NOTICE_LONG

        /** The next moment at which something happens by itself, or null when nothing is due. */
        fun nextWake(state: WatchState): Long? = listOfNotNull(
            state.requests.minOfOrNull { it.deadline },
            state.alerts.minOfOrNull { it.until },
            state.notice?.readUntil,
            state.emergency?.takeUnless { it.accepted }?.nextTry,
            state.endings.minOfOrNull { it.nextTry },
        ).minOrNull()
    }
}
