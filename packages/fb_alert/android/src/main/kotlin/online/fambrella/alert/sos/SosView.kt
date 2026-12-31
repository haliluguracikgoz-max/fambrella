package online.fambrella.alert.sos

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.add
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import online.fambrella.alert.sms.Phones
import online.fambrella.alert.sos.SosRecord.Sms
import online.fambrella.core.OwnSos
import online.fambrella.core.Reach
import online.fambrella.core.SosPerson
import online.fambrella.core.SosStage
import online.fambrella.core.toIso

/** How an own SOS looks to the screens, the watch and Dart. */
internal object SosView {
    /** For the other plugins. */
    fun own(r: SosRecord, setup: SosSetup) = OwnSos(r.shownId, r.kind, r.askedAt, stage(r), people(r, setup))

    /** How far it has got. Text messages count as the way it went for as long as nobody's phone rang. */
    fun stage(r: SosRecord): SosStage = when {
        SosPlan.someoneKnows(r) -> SosStage.Sent
        SosPlan.smsTo(r).isNotEmpty() -> SosStage.Sms
        r.accepted != null -> SosStage.Sent
        else -> SosStage.Sending
    }

    /**
     * Everybody it is meant for: the family in its own order, then those from outside who got an SMS. Of a silent SOS
     * only those the server names or who got an SMS, because the person may have left somebody out.
     */
    fun people(r: SosRecord, setup: SosSetup): List<SosPerson> {
        val texted = r.sms.filter { it.what != Sms.What.Clear && it.out }
        fun texted(memberId: String, phone: String?) =
            texted.any { it.memberId == memberId || phone != null && Phones.key(it.phone) == Phones.key(phone) }

        val known = r.people.associateBy { it.memberId }
        val order = setup.members.map { it.memberId } + known.keys.filter { id -> setup.members.none { it.memberId == id } }
        val family = order.mapNotNull { id ->
            val member = setup.members.firstOrNull { it.memberId == id }
            val person = known[id]
            val sms = texted(id, person?.phone ?: member?.phone)
            if (person == null && !sms && !r.loud) return@mapNotNull null
            val reach = person?.reach ?: Reach.Unreached
            SosPerson(id, member?.name ?: person?.name.orEmpty(), if (reach == Reach.Unreached && sms) Reach.Sms else reach)
        }
        val others = texted.filter { sms -> sms.memberId !in order && setup.member(sms.phone) == null }
            .distinctBy { Phones.key(it.phone) }
            .map { SosPerson(null, it.name.ifBlank { it.phone }, Reach.Sms) }
        return family + others
    }

    /** For Dart: `SosProgress` in `lib/fb_alert.dart`. [canText]: this phone can send text messages by itself. */
    fun json(r: SosRecord, setup: SosSetup, canText: Boolean): JsonObject = buildJsonObject {
        val people = people(r, setup)
        fun ids(least: Reach) = people.filter { it.reach >= least }.mapNotNull { it.memberId }
        put("id", r.shownId)
        put("kind", r.kind.id)
        put("startedAt", r.askedAt.toIso())
        put("stage", if (r.over) "ended" else if (r.accepted != null) "sent" else "sending")
        putJsonArray("sms") {
            texts(r, setup).forEach { (phone, name, sms) ->
                add(buildJsonObject {
                    put("memberId", (sms?.memberId ?: setup.member(phone)?.memberId)?.let(::JsonPrimitive) ?: JsonNull)
                    put("name", name.ifBlank { phone })
                    put("phone", phone)
                    put("state", state(sms, canText))
                })
            }
        }
        putJsonArray("reached") { ids(Reach.Reached).forEach { add(it) } }
        putJsonArray("seen") { ids(Reach.Seen).forEach { add(it) } }
        putJsonArray("coming") { ids(Reach.Coming).forEach { add(it) } }
        putJsonArray("near") { r.near.forEach { add(it) } }
        putJsonArray("unreached") {
            r.people.filter { it.reach == Reach.Unreached }.forEach { person ->
                add(buildJsonObject {
                    put("memberId", person.memberId)
                    put("name", person.name)
                    put("phone", person.phone?.let(::JsonPrimitive) ?: JsonNull)
                })
            }
        }
    }

    /**
     * Everybody this phone writes to, from the first moment on and in the order of the list: also those who will only
     * get a message when nobody can be told otherwise. So there is always somebody to call. After the end only those
     * it has written to.
     */
    private fun texts(r: SosRecord, setup: SosSetup): List<Triple<String, String, Sms?>> {
        val written = r.sms.filter { it.what != Sms.What.Clear }.associateBy { Phones.key(it.phone) }
        val planned = if (r.over || r.cutOff) emptyList() else SosPlan.recipients(r, setup)
        val listed = planned.map { Triple(it.phone, it.name, written[Phones.key(it.phone)]) }
        val keys = planned.map { Phones.key(it.phone) }.toSet()
        return listed + written.filterKeys { it !in keys }.values.map { Triple(it.phone, it.name, it) }
    }

    /** How far it has got with one person. */
    private fun state(sms: Sms?, canText: Boolean): String = when (sms?.state) {
        Sms.State.Sending -> "sending"
        Sms.State.Sent, Sms.State.Handed -> "sent"
        Sms.State.Delivered -> "delivered"
        Sms.State.Failed -> "failed"
        Sms.State.Waiting, null -> if (!canText) "none" else if (sms != null && sms.tries > 1) "failed" else "waiting"
    }
}
