package online.fambrella.widget

import java.time.Duration
import java.time.Instant
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonObjectBuilder
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.add
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject
import online.fambrella.core.DeviceConfig
import online.fambrella.core.Envelope
import online.fambrella.core.Face
import online.fambrella.core.Summary
import online.fambrella.core.toIso

/** The fictional family of all tests, on Ayşe's phone, on a Wednesday afternoon in Istanbul. */
internal object Samples {
    val now: Instant = Instant.parse("2026-12-30T11:05:00Z")

    fun ago(minutes: Long): Instant = now.minus(Duration.ofMinutes(minutes))

    /** Somebody in the summary. Times are minutes before [now]. */
    class Member(
        val id: String,
        val name: String,
        val color: Int,
        val place: String? = null,
        val since: Long? = null,
        val seen: Long? = 2,
        val state: String = "ok",
        val battery: Int? = 64,
        val photo: String? = null,
        val off: Boolean = false,
    ) {
        fun with(place: String? = this.place, since: Long? = this.since, seen: Long? = this.seen, state: String = this.state, battery: Int? = this.battery, name: String = this.name, photo: String? = this.photo, off: Boolean = this.off) =
            Member(id, name, color, place, since, seen, state, battery, photo, off)
    }

    val ayse = Member("m-ayse", "Ayşe", 2, "İş", 190)
    val mehmet = Member("m-mehmet", "Mehmet", 5, "İş", 260, battery = 71)
    val zeynep = Member("m-zeynep", "Zeynep", 4, "Okul", 340)
    val can = Member("m-can", "Can", 7, "Okul", 335, battery = 82)
    val nermin = Member("m-nermin", "Nermin", 1, "Ev", 60 * 14, battery = 9, state = "low_battery")
    val kemal = Member("m-kemal", "Kemal", 6, "Ev", 60 * 14, battery = 88)
    val elif = Member("m-elif", "Elif", 3, "Spor salonu", 40, battery = 55)

    fun summary(vararg others: Member, updated: Long = 1, change: JsonObjectBuilder.() -> Unit = {}): Summary =
        config(*others, updated = updated, change = change).summary!!

    fun config(vararg others: Member, updated: Long = 1, change: JsonObjectBuilder.() -> Unit = {}): DeviceConfig = DeviceConfig.parse(
        buildJsonObject {
            put("version", 1)
            putJsonObject("summary") {
                put("updatedAt", ago(updated).toIso())
                put("familyId", "f-1")
                put("familyName", "Yılmaz")
                put("meId", ayse.id)
                putJsonArray("members") {
                    for (m in listOf(ayse) + others) addJsonObject {
                        put("memberId", m.id)
                        put("name", m.name)
                        put("colorIndex", m.color)
                        put("photoUrl", m.photo)
                        put("state", m.state)
                        put("off", m.off)
                        put("placeName", m.place)
                        put("since", m.since?.let { ago(it).toIso() })
                        put("lastSeenAt", m.seen?.let { ago(it).toIso() })
                        put("battery", if (m.battery == null) JsonNull else buildJsonObject { put("pct", m.battery); put("charging", false) })
                        put("phone", JsonNull)
                    }
                }
                putJsonArray("sos") { }
                change()
            }
        },
    )!!

    /** Ayşe's licence is over. */
    fun off(alarms: Boolean = true): DeviceConfig = DeviceConfig.parse(buildJsonObject {
        put("version", 2)
        put("off", true)
        put("alarms", alarms)
        put("summary", JsonNull)
    })!!

    /** What comes to a phone when [member] calls for help. */
    fun call(member: Member, kind: String = "sos", quiet: Boolean = false, type: String = "sos.start", minutes: Long = 0): Envelope = Envelope.parse(buildJsonObject {
        put("id", "e-$type-${member.id}-$kind")
        put("type", type)
        put("at", ago(minutes).toIso())
        put("familyId", "f-1")
        put("memberId", member.id)
        put("priority", "critical")
        putJsonObject("notify") {
            put("title", member.name)
            putJsonObject("face") { put("name", member.name); put("colorIndex", member.color) }
        }
        putJsonObject("data") {
            put("sosId", "s-${member.id}")
            put("name", member.name)
            put("kind", kind)
            put("quiet", quiet)
            put("startedAt", ago(minutes).toIso())
        }
    })!!

    fun JsonObjectBuilder.question(from: Member?, help: Boolean = true, minutes: Long = 1) = putJsonObject("question") {
        put("checkinId", "c-1")
        put("fromMemberId", from?.let { JsonPrimitive(it.id) } ?: JsonNull)
        put("fromName", from?.name)
        put("askedAt", ago(minutes).toIso())
        put("okToken", "ok-1")
        put("helpToken", if (help) "help-1" else null)
    }

    fun JsonObjectBuilder.sos(member: Member, minutes: Long, kind: String = "sos") = putJsonArray("sos") { add(alarm(member, minutes, kind)) }

    fun alarm(member: Member, minutes: Long, kind: String = "sos"): JsonObject = buildJsonObject {
        put("sosId", "s-${member.id}")
        put("memberId", member.id)
        put("name", member.name)
        put("kind", kind)
        put("startedAt", ago(minutes).toIso())
    }

    /** Somebody calls while Fambrella is off here. */
    fun calls(member: Member, minutes: Long) = listOf(Call("s-${member.id}", member.id, member.name, Face(member.name, member.color, null), ago(minutes), "f-1"))

    fun press(state: Press.State, secondsAgo: Long = 1, message: String? = null) = Press(state, now.minusSeconds(secondsAgo), message)

    fun facts(
        summary: Summary? = summary(mehmet, zeynep, can, nermin),
        signedIn: Boolean = true,
        off: Boolean = false,
        canCall: Boolean = true,
        calls: List<Call> = emptyList(),
        paused: Boolean = false,
        connected: Boolean = true,
        heardMinutesAgo: Long? = 1,
        ownSos: OwnAlarm? = null,
        press: Press? = null,
        answered: Set<String> = emptySet(),
        now: Instant = this.now,
    ) = Facts(signedIn, off, canCall, paused, summary.takeUnless { off }, calls, connected, heardMinutesAgo?.let(::ago), ownSos, press, answered, "112", now)
}
