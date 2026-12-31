package online.fambrella.alert.sos

import java.time.Instant
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import online.fambrella.alert.Moment
import online.fambrella.alert.sms.Phones
import online.fambrella.core.LocPoint
import online.fambrella.core.Reach
import online.fambrella.core.SosEnd
import online.fambrella.core.SosKind
import online.fambrella.core.bool
import online.fambrella.core.int
import online.fambrella.core.obj
import online.fambrella.core.objects
import online.fambrella.core.text
import online.fambrella.core.texts
import online.fambrella.core.time
import online.fambrella.core.toIso

/**
 * Everything this phone knows about an SOS it has started. It is written to disk after every change, so that the SOS
 * goes on where it was when the process is killed or the phone restarts.
 */
internal data class SosRecord(
    val id: String,
    /** The name the server has for it, when it had begun on another device of the person before. */
    val serverId: String? = null,
    val kind: SosKind,
    /** When the person asked for help, on the server's clock. */
    val askedAt: Instant,
    /** When this phone took it on; all waiting counts from here. */
    val began: Moment,
    /** How the family calls the person. */
    val name: String = "",
    val note: String? = null,
    /** The newest usable position. */
    val point: LocPoint? = null,
    /** What the server was told last. Null: nothing yet. */
    val told: Told? = null,
    /** Since when the server has it. Null: no answer yet. */
    val accepted: Moment? = null,
    /** The server has answered, but not with yes. It will tell nobody. */
    val refused: Boolean = false,
    /** The server has it, but there is nobody in the family it could tell. */
    val alone: Boolean = false,
    /** This phone was signed out meanwhile. The server is nothing it can talk to any more, only messages are left. */
    val cutOff: Boolean = false,
    val people: List<Person> = emptyList(),
    /** The server has spoken of everybody. Until then somebody who is missing in [people] may not know either. */
    val complete: Boolean = false,
    /**
     * The numbers, as [Phones.key], of those the server has told of a silent SOS without a sound, because they are close
     * by and the danger may stand next to them, too. As its last report had them; empty as long as there is none.
     */
    val quiet: Set<String> = emptySet(),
    /** The same people by member id, for the page on which the person ends it. */
    val near: List<String> = emptyList(),
    val sms: List<Sms> = emptyList(),
    val ending: Ending? = null,
) {
    /** What the last call to the server contained. */
    data class Told(val kind: SosKind, val pointAt: Instant?, val found: Boolean, val smsTo: List<String>, val at: Moment)

    /** A family member the server has told about it, or tried to. */
    data class Person(
        val memberId: String,
        val name: String,
        val phone: String?,
        val reach: Reach,
        /** When they said that they are coming. That may have waited for the internet, for up to an hour. */
        val comingAt: Instant? = null,
    )

    /** How it ended. */
    data class Ending(
        val reason: SosEnd,
        val at: Instant,
        val since: Moment,
        /** The person has said so. Otherwise somebody else ended it, or the time was up. */
        val confirmed: Boolean,
        /** The server knows. */
        val told: Boolean,
    )

    /** One message to one phone. */
    data class Sms(
        val phone: String,
        val name: String,
        val memberId: String?,
        val what: What,
        val state: State,
        /** Since when it is in this state. */
        val since: Moment,
        val tries: Int = 0,
        /** Into how many parts it was cut. */
        val parts: Int = 0,
        /**
         * How often the person has opened it in the SMS app. Whether they pressed "send" there, and whether it went out, we
         * never learn. So this never counts as sent: it goes on waiting.
         */
        val opened: Int = 0,
    ) {
        /** [Loud] follows a silent SOS that was made loud, so somebody may get both. */
        enum class What { Loud, Silent, Clear }

        enum class State {
            /** To be sent, or to be tried again. */
            Waiting,

            /** With the phone network, no result yet. */
            Sending,
            Sent,

            /** The other phone has confirmed it. */
            Delivered,

            /** Trying again is useless. */
            Failed,
        }

        /** The same for the same message to the same phone, however the number is written. */
        val key: String get() = "${what.name}:${Phones.key(phone)}"

        /** Whether this phone has sent it, so that it may have arrived. */
        val out: Boolean get() = state != State.Waiting && state != State.Failed
    }

    val loud: Boolean get() = kind != SosKind.Silent
    val over: Boolean get() = ending != null

    /** The id everybody else knows it by. */
    val shownId: String get() = serverId ?: id

    fun isCalled(name: String?): Boolean = name != null && (name == id || name == serverId)

    fun toJson(): JsonObject = buildJsonObject {
        put("id", id)
        put("serverId", serverId)
        put("kind", kind.id)
        put("askedAt", askedAt.toIso())
        put("began", began.toJson())
        put("name", name)
        put("note", note)
        put("point", point?.toJson() ?: JsonNull)
        put("told", told?.let { t ->
            buildJsonObject {
                put("kind", t.kind.id)
                put("pointAt", t.pointAt?.toIso())
                put("found", t.found)
                putJsonArray("smsTo") { t.smsTo.forEach { add(it) } }
                put("at", t.at.toJson())
            }
        } ?: JsonNull)
        put("accepted", accepted?.toJson() ?: JsonNull)
        put("refused", refused)
        put("alone", alone)
        put("cutOff", cutOff)
        putJsonArray("people") {
            people.forEach { p ->
                add(buildJsonObject {
                    put("memberId", p.memberId)
                    put("name", p.name)
                    put("phone", p.phone)
                    put("reach", p.reach.name)
                    put("comingAt", p.comingAt?.toIso())
                })
            }
        }
        put("complete", complete)
        putJsonArray("quiet") { quiet.forEach { add(it) } }
        putJsonArray("near") { near.forEach { add(it) } }
        putJsonArray("sms") {
            sms.forEach { m ->
                add(buildJsonObject {
                    put("phone", m.phone)
                    put("name", m.name)
                    put("memberId", m.memberId)
                    put("what", m.what.name)
                    put("state", m.state.name)
                    put("since", m.since.toJson())
                    put("tries", m.tries)
                    put("parts", m.parts)
                    put("opened", m.opened)
                })
            }
        }
        put("ending", ending?.let { e ->
            buildJsonObject {
                put("reason", e.reason.id)
                put("at", e.at.toIso())
                put("since", e.since.toJson())
                put("confirmed", e.confirmed)
                put("told", e.told)
            }
        } ?: JsonNull)
    }

    companion object {
        /** Reads a stored record. Whatever cannot be read costs only itself; without id and start it is none. */
        fun parse(json: JsonObject?): SosRecord? {
            json ?: return null
            val began = Moment.parse(json.obj("began")) ?: return null
            return SosRecord(
                id = json.text("id") ?: return null,
                serverId = json.text("serverId"),
                kind = kind(json.text("kind")),
                askedAt = json.time("askedAt") ?: return null,
                began = began,
                name = json.text("name").orEmpty(),
                note = json.text("note"),
                point = LocPoint.parse(json.obj("point")),
                told = json.obj("told")?.let { t ->
                    Told(kind(t.text("kind")), t.time("pointAt"), t.bool("found") ?: false, t.texts("smsTo"), Moment.parse(t.obj("at")) ?: began)
                },
                accepted = Moment.parse(json.obj("accepted")),
                refused = json.bool("refused") ?: false,
                alone = json.bool("alone") ?: false,
                cutOff = json.bool("cutOff") ?: false,
                people = json.objects("people").mapNotNull { p ->
                    Person(
                        p.text("memberId") ?: return@mapNotNull null, p.text("name").orEmpty(), p.text("phone"),
                        one(p.text("reach"), Reach.Unreached), p.time("comingAt"),
                    )
                },
                complete = json.bool("complete") ?: false,
                quiet = json.texts("quiet").toSet(),
                near = json.texts("near"),
                sms = json.objects("sms").mapNotNull { m ->
                    Sms(
                        phone = m.text("phone") ?: return@mapNotNull null,
                        name = m.text("name").orEmpty(),
                        memberId = m.text("memberId"),
                        what = one(m.text("what"), Sms.What.Loud),
                        state = one(m.text("state"), Sms.State.Waiting),
                        since = Moment.parse(m.obj("since")) ?: began,
                        tries = m.int("tries") ?: 0,
                        parts = m.int("parts") ?: 0,
                        opened = m.int("opened") ?: 0,
                    )
                },
                ending = json.obj("ending")?.let { e ->
                    Ending(
                        reason = SosEnd.entries.firstOrNull { it.id == e.text("reason") } ?: SosEnd.Safe,
                        at = e.time("at") ?: return@let null,
                        since = Moment.parse(e.obj("since")) ?: began,
                        confirmed = e.bool("confirmed") ?: false,
                        told = e.bool("told") ?: false,
                    )
                },
            )
        }

        /** An unknown kind counts as loud: too much help is better than none. */
        private fun kind(id: String?) = SosKind.entries.firstOrNull { it.id == id } ?: SosKind.Sos

        private inline fun <reified T : Enum<T>> one(name: String?, otherwise: T): T =
            enumValues<T>().firstOrNull { it.name == name } ?: otherwise
    }
}

/** `null` as JSON null. The one of kotlinx takes no text that may be missing. */
private fun kotlinx.serialization.json.JsonObjectBuilder.put(key: String, value: String?) {
    put(key, if (value == null) JsonNull else JsonPrimitive(value))
}
