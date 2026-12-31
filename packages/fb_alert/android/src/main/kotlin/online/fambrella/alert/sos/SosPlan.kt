package online.fambrella.alert.sos

import java.time.Duration
import java.time.Instant
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import online.fambrella.alert.Moment
import online.fambrella.alert.sms.Phones
import online.fambrella.alert.sos.SosRecord.Sms
import online.fambrella.alert.sos.SosRecord.Sms.State
import online.fambrella.alert.sos.SosRecord.Sms.What
import online.fambrella.core.LocPoint
import online.fambrella.core.Reach
import online.fambrella.core.SosEnd
import online.fambrella.core.SosKind
import online.fambrella.core.bool
import online.fambrella.core.obj
import online.fambrella.core.objects
import online.fambrella.core.text
import online.fambrella.core.texts
import online.fambrella.core.time
import online.fambrella.core.toIso

/**
 * What happens to an SOS of this phone, and what is to be done for it now.
 *
 * Nothing here remembers a step it has asked for: [next] looks at the record and names what is missing. That is why an
 * SOS can be taken up again at any point after the process was killed or the phone was restarted.
 */
internal object SosPlan {
    /** So long the server has to make somebody's phone ring. Then this phone writes to whoever does not know yet. */
    const val UNREACHED_MS = 20_000L

    /** So long somebody has to react. A phone that rings unheard is no help, so then everybody gets a message. */
    const val UNHEARD_MS = 180_000L

    /** Without a usable position the SMS waits this much longer for one, if the phone is just looking for it. */
    const val POINT_GRACE_MS = 7_000L

    /** When the server has it but says nothing about anybody, it is asked again after this time. */
    const val ASK_AGAIN_MS = 15_000L

    /** After a refusal the server is tried again after this time. */
    const val REFUSED_MS = 60_000L

    /** After this long without a result a message counts as not sent. */
    const val RESULT_MS = 120_000L

    /** So long an SOS that is over can still be seen, so that every screen notices how it ended. */
    const val SHOWN_MS = 5_000L

    /** Messages that say that it is over are given up after this time. */
    const val CLEAR_MS = 3_600_000L

    /** The server ends an SOS after twelve hours. A phone that does not hear from it does the same a little later. */
    const val LIFE_MS = 43_500_000L

    /** Android asks the person before an app sends more than 30 parts in half an hour. */
    const val PARTS = 28
    const val PARTS_WINDOW_MS = 1_800_000L

    private const val TELL_SMS_MS = 10_000L
    private const val RING_MS = 10_000L
    private val STALE: Duration = Duration.ofMinutes(10)
    private val FRESH: Duration = Duration.ofSeconds(20)
    private val PAUSES_S = listOf(0, 5, 10, 20, 30, 45, 60)
    private val ARRIVES = setOf(State.Sent, State.Delivered)

    /** The state of the phone that a decision depends on. */
    data class Around(
        /** A position is being looked for right now. */
        val locating: Boolean = false,
        /** The phone may send SMS by itself. Otherwise the person sends them from the SMS app. */
        val direct: Boolean = true,
        /** Airplane mode: trying would only cost time. */
        val radioOff: Boolean = false,
    )

    /** What is to be done now. */
    data class Next(
        val record: SosRecord,
        /** The server has to be told (again). */
        val tell: Boolean = false,
        /** The server has to be told that it is over. */
        val tellEnd: Boolean = false,
        /** Messages to send now. */
        val send: List<Sms> = emptyList(),
        /** Messages the person has to send from the SMS app: first those that were not opened there yet. */
        val byHand: List<Sms> = emptyList(),
        /** When to look again if nothing happens before. Null: only when something happens. */
        val againMs: Long? = null,
        /** Nothing is left to do; the record can go. */
        val done: Boolean = false,
    )

    /** What is to be done for [record] at the moment [now]. */
    fun next(record: SosRecord, setup: SosSetup, around: Around, now: Moment): Next {
        val times = mutableListOf<Long>()
        val lifeMs = LIFE_MS - (now - record.began)
        if (!record.over) times += lifeMs
        var r = if (record.over || lifeMs > 0) record else expired(record, now)
        // After a restart the family is only known a moment later.
        if (r.name.isEmpty() && !r.cutOff) r = r.copy(name = setup.myName)
        r = r.copy(sms = r.sms.map { settle(it, now, times) })
        r = if (r.over) farewell(r, now) else alarm(r, setup, around, now, times)

        val waiting = r.sms.filter { it.state == State.Waiting && wanted(it, r, setup, now) }
        val (send, byHand) = when {
            // Nor from the SMS app: a message that cannot leave must not be offered as ready.
            around.radioOff -> emptyList<Sms>() to emptyList()
            // The SMS app on the screen would give a silent SOS away.
            !around.direct -> emptyList<Sms>() to waiting.filter { r.loud }.sortedBy { it.opened }
            else -> waiting.filter { due(it, now, times) && fits(it, r, now, times) } to emptyList()
        }

        val untilBadNews = UNREACHED_MS - (now - r.began)
        if (!r.over && untilBadNews > 0) times += untilBadNews

        val busy = r.sms.any { it.state == State.Sending } || waiting.isNotEmpty()
        val goneMs = r.ending?.let { ending -> (if (busy) CLEAR_MS else SHOWN_MS) - (now - ending.since) }
        if (goneMs != null) times += goneMs
        return Next(
            record = r,
            tell = !r.over && toTell(r, now, times),
            tellEnd = r.ending != null && !r.ending.told,
            send = send,
            byHand = byHand,
            againMs = times.minOrNull()?.coerceAtLeast(50),
            done = r.ending != null && r.ending.told && goneMs != null && goneMs <= 0,
        )
    }

    // Who gets a message

    /**
     * The rules of `docs/api/device.md` "When the phone sends SMS". To everybody on the list when the server does not
     * answer, refuses, has nobody to tell, or has made nobody's phone ring after 20 s, and when nobody has reacted
     * after 3 minutes. If somebody's phone rang, until then only to those it could not reach, or, when it has not
     * spoken of everybody by then, to all but those whose phone rang. For a silent SOS to nobody: a message stays in the
     * list of the phone. And never to anybody in [SosRecord.quiet].
     */
    private fun alarm(r: SosRecord, setup: SosSetup, around: Around, now: Moment, times: MutableList<Long>): SosRecord {
        // The lists on this phone may belong to somebody else by now.
        if (r.cutOff) return r
        val age = now - r.began
        val people = mutableListOf<Sms>()
        fun add(phone: String, name: String, memberId: String?) {
            people += sms(r, setup, phone, name, memberId, now)
        }

        if (!someoneKnows(r)) {
            val wait = when {
                r.alone || r.refused -> 0L
                r.accepted == null -> setup.serverTimeoutMs
                else -> UNREACHED_MS
            }
            // A message without a place helps little: the phone gets a moment longer if it is about to find one.
            val old = r.point == null || Duration.between(r.point.at, r.askedAt) > STALE
            val left = wait + (if (old && around.locating) POINT_GRACE_MS else 0L) - age
            if (left > 0) times += left else recipients(r, setup).forEach { add(it.phone, it.name, null) }
        } else {
            val unreached = r.people.filter { r.loud && it.reach == Reach.Unreached && Phones.usable(it.phone) }
            if (age >= UNREACHED_MS) {
                unreached.forEach { add(it.phone.orEmpty(), it.name, it.memberId) }
                if (r.loud && !r.complete) setup.recipients(r.kind)
                    .filter { unknown(r, setup.member(it.phone)?.memberId) }
                    .forEach { add(it.phone, it.name, null) }
            } else if (unreached.isNotEmpty() || r.loud && !r.complete) times += UNREACHED_MS - age
            if (unheard(r, now)) recipients(r, setup).forEach { add(it.phone, it.name, null) }
            else if (!someoneReacts(r)) times += UNHEARD_MS - age
        }

        return r.with(people)
    }

    /** Whoever gets a message when nobody can be told otherwise. */
    fun recipients(r: SosRecord, setup: SosSetup) = setup.recipients(r.kind).filterNot { isQuiet(r, it.phone) }

    /** An SMS rings and says the name, next to the danger: that is what the server has kept this person's phone from. */
    private fun isQuiet(r: SosRecord, phone: String): Boolean = !r.loud && Phones.key(phone) in r.quiet

    private fun sms(r: SosRecord, setup: SosSetup, phone: String, name: String, memberId: String?, now: Moment) =
        Sms(phone, name, memberId ?: setup.member(phone)?.memberId, if (r.loud) What.Loud else What.Silent, State.Waiting, now)

    /** Everybody once. */
    private fun SosRecord.with(messages: List<Sms>): SosRecord {
        val known = sms.mapTo(mutableSetOf()) { it.key }
        return copy(sms = sms + messages.filter { known.add(it.key) })
    }

    /** Whether the phone of anybody in the family rang for it. */
    fun someoneKnows(r: SosRecord): Boolean = r.people.any { it.reach >= Reach.Reached }

    private fun someoneReacts(r: SosRecord): Boolean = r.people.any { it.reach >= Reach.Seen }

    /**
     * The first good news came at once, and then the connection broke: of this person nothing was said. [memberId] is
     * null for somebody from outside the family, of whom the server never says anything.
     */
    private fun unknown(r: SosRecord, memberId: String?): Boolean =
        !r.complete && r.people.none { it.memberId == memberId }

    /** Phones rang, but for too long nobody has looked. */
    private fun unheard(r: SosRecord, now: Moment): Boolean = now - r.began >= UNHEARD_MS && !someoneReacts(r)

    /**
     * The bad news that has to be said plainly: the server has reached nobody, and no message has gone out either.
     * [next] looks again when that may have changed.
     */
    fun nobodyKnows(r: SosRecord, now: Moment): Boolean =
        now - r.began >= UNREACHED_MS && !someoneKnows(r) && r.sms.none { it.state in ARRIVES }

    /** Whoever got a message, or may have got one by hand, hears that it is over. What was not sent yet is dropped. */
    private fun farewell(r: SosRecord, now: Moment): SosRecord {
        val clear = r.sms.filter { it.what != What.Clear && (it.out || it.opened > 0) }
            .distinctBy { Phones.key(it.phone) }
            .map { Sms(it.phone, it.name, it.memberId, What.Clear, State.Waiting, now) }
        return r.copy(sms = r.sms.filter { it.what == What.Clear || it.state != State.Waiting }).with(clear)
    }

    /** Whether a waiting message is still needed. The server may have made the person's phone ring in the meantime. */
    private fun wanted(sms: Sms, r: SosRecord, setup: SosSetup, now: Moment): Boolean {
        if (isQuiet(r, sms.phone)) return false
        if (sms.what == What.Clear || !someoneKnows(r) || unheard(r, now)) return true
        if (!r.loud) return false
        // Nobody else can tell somebody from outside the family.
        val memberId = sms.memberId ?: setup.member(sms.phone)?.memberId ?: return true
        return unknown(r, memberId) || r.people.firstOrNull { it.memberId == memberId }?.reach == Reach.Unreached
    }

    // When a message goes out

    /** A message without a result for too long is tried again. After a restart of the phone the result never comes. */
    private fun settle(sms: Sms, now: Moment, times: MutableList<Long>): Sms {
        if (sms.state != State.Sending) return sms
        val left = RESULT_MS - (now - sms.since)
        if (left <= 0 || sms.since.boot != now.boot) return sms.copy(state = State.Waiting, since = now)
        times += left
        return sms
    }

    private fun due(sms: Sms, now: Moment, times: MutableList<Long>): Boolean {
        val pause = when {
            sms.tries < PAUSES_S.size -> PAUSES_S[sms.tries] * 1000L
            sms.tries < 30 -> 60_000L
            else -> 300_000L
        }
        val left = pause - (now - sms.since)
        if (left > 0) times += left
        return left <= 0
    }

    /** A cry for help never waits because of Android's limit; the message that all is well does. */
    private fun fits(sms: Sms, r: SosRecord, now: Moment, times: MutableList<Long>): Boolean {
        if (sms.what != What.Clear) return true
        val recent = r.sms.filter { it.out && now - it.since < PARTS_WINDOW_MS }
        if (recent.sumOf { it.parts } < PARTS) return true
        times += recent.minOf { PARTS_WINDOW_MS - (now - it.since) }
        return false
    }

    // What the server has to know

    /** Whether it knows less than we do. */
    private fun toTell(r: SosRecord, now: Moment, times: MutableList<Long>): Boolean {
        if (r.cutOff) return false
        val told = r.told ?: return true
        val age = now - told.at
        fun after(ms: Long): Boolean {
            if (age < ms) times += ms - age
            return age >= ms
        }
        return when {
            told.kind != r.kind -> true
            r.point != null && !told.found && (told.pointAt == null || r.point.at > told.pointAt) -> true
            r.refused -> after(REFUSED_MS)
            // Nobody has said yet of everybody whether they were reached. The answer to a repeated call says it, too.
            r.accepted != null && !r.alone && !r.complete && after(ASK_AGAIN_MS) -> true
            told.smsTo == smsTo(r) -> false
            // Not after every single message: when all results are in, or after a moment.
            else -> r.sms.none { it.state == State.Sending } || after(TELL_SMS_MS)
        }
    }

    /** The call that says all we know. Sent again it only adds what is new. */
    fun body(r: SosRecord): JsonObject = buildJsonObject {
        put("id", r.id)
        put("kind", r.kind.id)
        put("at", r.askedAt.toIso())
        put("point", r.point?.toJson() ?: JsonNull)
        put("note", r.note?.let(::JsonPrimitive) ?: JsonNull)
        putJsonArray("smsSentTo") { smsTo(r).forEach { add(it) } }
    }

    /** What the server knows once it has [body]. */
    fun told(r: SosRecord, now: Moment) = SosRecord.Told(r.kind, r.point?.at, isFound(r), smsTo(r), now)

    /** Whether the position is one from the emergency itself, not from before, and exact enough to find somebody. */
    fun isFound(r: SosRecord): Boolean =
        r.point != null && r.point.at >= r.askedAt.minus(FRESH) && r.point.accuracy <= Finder.EXACT_M

    /** Who got an SMS: the numbers as they stood in the list, because two people can have the same name. */
    fun smsTo(r: SosRecord): List<String> =
        r.sms.filter { it.what != What.Clear && it.state in ARRIVES }
            .distinctBy { Phones.key(it.phone) }
            .map { it.phone }

    // What happens to it

    /** The kind of an SOS can only become louder. For those who hear of it now, it begins now. */
    fun louder(r: SosRecord, at: Instant, now: Moment): SosRecord = when {
        r.loud || r.over -> r
        else -> r.copy(
            kind = SosKind.Sos, askedAt = at, began = now, accepted = null, refused = false, alone = false,
            people = emptyList(), complete = false, quiet = emptySet(), near = emptyList(),
            sms = r.sms.filter { it.state != State.Waiting },
        )
    }

    /** A new position. A rough one does not replace a good one that is hardly older. */
    fun located(r: SosRecord, point: LocPoint): SosRecord {
        val old = r.point
        val worse = old != null && point.accuracy > 200 && point.accuracy > old.accuracy * 4 &&
            Duration.between(old.at, point.at) < Duration.ofMinutes(2)
        return if (old != null && (point.at <= old.at || worse)) r else r.copy(point = point)
    }

    /** The answer to the call that starts it: one entry for every family of the person. */
    fun answered(r: SosRecord, answer: JsonElement?, setup: SosSetup, at: Instant, now: Moment): SosRecord {
        val families = (answer as? JsonObject)?.objects("items").orEmpty()
        // An answer to the silent call says nothing about the loud one that follows it.
        val silent = families.isNotEmpty() && families.all { it.text("kind") == SosKind.Silent.id }
        if (r.over || r.told?.kind != r.kind || silent && r.loud) return r
        if (families.isNotEmpty() && families.all { it.text("endedAt") != null }) return endedElsewhere(r, families.last(), setup, at, now)

        val responses = families.flatMap { it.objects("responses") }
        // Right after the start no phone can have rung yet; that only means something a little later.
        val tooEarly = r.accepted == null || now - r.accepted < RING_MS
        val people = responses.mapNotNull { response ->
            val id = response.text("memberId") ?: return@mapNotNull null
            val reach = when {
                response.text("comingAt") != null -> Reach.Coming
                response.text("seenAt") != null -> Reach.Seen
                response.bool("reached") == true -> Reach.Reached
                tooEarly -> return@mapNotNull null
                else -> Reach.Unreached
            }
            SosRecord.Person(id, setup.name(id), setup.phone(id), reach, response.time("comingAt"))
        }
        return r.copy(
            // The emergency may have begun on another device of the person. Then it keeps the name it has there.
            serverId = families.firstNotNullOfOrNull { it.text("id") }?.takeIf { it != r.id } ?: r.serverId,
            accepted = r.accepted ?: now,
            refused = false,
            // Also without any family: whoever was removed from the last one still has their emergency contacts.
            alone = (answer as? JsonObject)?.get("items") != null && responses.isEmpty(),
            people = merge(r.people, people),
            complete = r.complete || !tooEarly,
        )
    }

    /** The server does not take it, so this phone has to tell everybody itself. */
    fun refused(r: SosRecord): SosRecord = if (r.accepted != null || r.over) r else r.copy(refused = true)

    /** The data of `sos.reach`: who knows by now. */
    fun reached(r: SosRecord, data: JsonObject, setup: SosSetup, now: Moment): SosRecord {
        if (!r.isCalled(data.text("sosId")) || r.over) return r
        fun people(key: String, reach: Reach) =
            data.texts(key).map { SosRecord.Person(it, setup.name(it), setup.phone(it), reach, data.obj("comingAt")?.time(it)) }
        val unreached = data.objects("unreached").mapNotNull { p ->
            val id = p.text("memberId") ?: return@mapNotNull null
            SosRecord.Person(id, p.text("name") ?: setup.name(id), p.text("phone") ?: setup.phone(id), Reach.Unreached)
        }
        val all = unreached + people("reached", Reach.Reached) + people("seen", Reach.Seen) + people("coming", Reach.Coming)
        val people = merge(r.people, all)
        val near = data.texts("quiet")
        val numbers = setup.members.filter { it.memberId in near }.map { it.phone } + people.filter { it.memberId in near }.map { it.phone }
        return r.copy(
            accepted = r.accepted ?: now, refused = false, alone = false, people = people,
            complete = r.complete || data.bool("complete") != false,
            // Whoever has gone away meanwhile is not in it any more. By number, because they may be a contact as well.
            quiet = numbers.filterNotNull().mapTo(mutableSetOf(), Phones::key),
            near = near,
        )
    }

    /** A message is on its way to the network. */
    fun sending(r: SosRecord, sms: Sms, now: Moment): SosRecord =
        change(r, sms.key) { it.copy(state = State.Sending, since = now, tries = it.tries + 1) }

    /** Into how many parts it was cut. */
    fun cut(r: SosRecord, key: String, parts: Int): SosRecord = change(r, key) { it.copy(parts = parts) }

    /** What became of it. */
    fun result(r: SosRecord, key: String, state: State, now: Moment): SosRecord = change(r, key) {
        when {
            // A late report never makes good news worse.
            it.state == State.Delivered || it.state == State.Sent && state != State.Delivered -> it
            else -> it.copy(state = state, since = now)
        }
    }

    /** The person has opened it in the SMS app. */
    fun opened(r: SosRecord, key: String): SosRecord = change(r, key) { it.copy(opened = it.opened + 1) }

    /** The radio is back: what waits is tried at once. */
    fun radioBack(r: SosRecord): SosRecord =
        r.copy(sms = r.sms.map { if (it.state == State.Waiting) it.copy(tries = 0) else it })

    /** The person has ended it on this phone. After "I'm safe" they may still say that it was a mistake. */
    fun ended(r: SosRecord, reason: SosEnd, at: Instant, now: Moment): SosRecord = when {
        r.ending == null -> r.copy(ending = SosRecord.Ending(reason, at, now, confirmed = true, told = r.cutOff))
        r.ending.confirmed && reason == SosEnd.Mistake && r.ending.reason != reason ->
            r.copy(ending = r.ending.copy(reason = reason, told = r.cutOff))
        else -> r
    }

    /** The time is up, and nobody has said that all is well. */
    private fun expired(r: SosRecord, now: Moment): SosRecord =
        r.copy(ending = SosRecord.Ending(SosEnd.Safe, r.askedAt.plusMillis(LIFE_MS), now, confirmed = false, told = true))

    /**
     * This phone is signed out in the middle of it, perhaps by the very person it is about. Everybody on the list gets
     * a message now, because the list goes with the account, except [SosRecord.quiet]: the server goes on telling them.
     * When it is over already, nobody is left to tell the server.
     */
    fun cutOff(r: SosRecord, setup: SosSetup, now: Moment): SosRecord = when {
        r.cutOff -> r
        r.ending != null -> r.copy(cutOff = true, ending = r.ending.copy(told = true))
        else -> r.copy(cutOff = true, accepted = null, people = emptyList())
            .with(recipients(r, setup).map { sms(r, setup, it.phone, it.name, null, now) })
    }

    /**
     * The server says that it is over; [said] holds `reason` and `endedBy`. Unless it was the person on another device,
     * nobody may read that all is well: somebody else has ended it, or the time was up.
     */
    fun endedElsewhere(r: SosRecord, said: JsonObject, setup: SosSetup, at: Instant, now: Moment): SosRecord {
        if (r.over) return r
        val reason = SosEnd.entries.firstOrNull { it.id == said.text("reason") }
        val confirmed = reason != null && said.text("endedBy") in setup.myIds
        return r.copy(ending = SosRecord.Ending(reason ?: SosEnd.Safe, at, now, confirmed, told = true))
    }

    private fun change(r: SosRecord, key: String, how: (Sms) -> Sms) =
        r.copy(sms = r.sms.map { if (it.key == key) how(it) else it })

    /** Keeps the best news about everybody; whoever was reached once stays reached. */
    private fun merge(old: List<SosRecord.Person>, new: List<SosRecord.Person>): List<SosRecord.Person> {
        val people = LinkedHashMap<String, SosRecord.Person>()
        for (p in old + new) {
            val before = people[p.memberId]
            people[p.memberId] = when {
                before == null -> p
                else -> before.copy(
                    name = p.name.ifBlank { before.name },
                    phone = p.phone ?: before.phone,
                    reach = maxOf(before.reach, p.reach),
                    comingAt = p.comingAt ?: before.comingAt,
                )
            }
        }
        return people.values.toList()
    }

    private fun SosSetup.name(id: String) = members.firstOrNull { it.memberId == id }?.name.orEmpty()

    private fun SosSetup.phone(id: String) = members.firstOrNull { it.memberId == id }?.phone
}
