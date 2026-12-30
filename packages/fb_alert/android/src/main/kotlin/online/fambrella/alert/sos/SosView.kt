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

/** How an own SOS looks to the screens, the watch and Dart. */
internal object SosView {
    /** For the other plugins. */
    fun own(r: SosRecord, setup: SosSetup) = OwnSos(r.id, r.kind, r.askedAt, stage(r), people(r, setup))

    /** How far it has got. Text messages only count as the way it went while the server could not tell anybody. */
    fun stage(r: SosRecord): SosStage = when {
        r.accepted != null && !r.alone -> SosStage.Sent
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
        val others = texted.filter { sms -> sms.memberId == null && setup.member(sms.phone) == null }
            .distinctBy { Phones.key(it.phone) }
            .map { SosPerson(null, it.name.ifBlank { it.phone }, Reach.Sms) }
        return family + others
    }

    /** For Dart: `SosProgress` in `lib/fb_alert.dart`. */
    fun json(r: SosRecord, setup: SosSetup): JsonObject = buildJsonObject {
        val people = people(r, setup)
        fun ids(least: Reach) = people.filter { it.reach >= least }.mapNotNull { it.memberId }
        put("id", r.id)
        put("kind", r.kind.id)
        put("stage", if (r.over) "ended" else stage(r).id)
        putJsonArray("sms") {
            r.sms.filter { it.what != Sms.What.Clear }.distinctBy { Phones.key(it.phone) }.forEach { sms ->
                add(buildJsonObject {
                    put("name", sms.name.ifBlank { sms.phone })
                    put("sent", sent(sms)?.let(::JsonPrimitive) ?: JsonNull)
                })
            }
        }
        putJsonArray("reached") { ids(Reach.Reached).forEach { add(it) } }
        putJsonArray("seen") { ids(Reach.Seen).forEach { add(it) } }
        putJsonArray("coming") { ids(Reach.Coming).forEach { add(it) } }
    }

    /** True: sent, false: did not work so far, null: on its way. */
    fun sent(sms: Sms): Boolean? = when (sms.state) {
        Sms.State.Sent, Sms.State.Delivered, Sms.State.Handed -> true
        Sms.State.Failed -> false
        Sms.State.Waiting -> if (sms.tries > 1) false else null
        Sms.State.Sending -> null
    }
}
