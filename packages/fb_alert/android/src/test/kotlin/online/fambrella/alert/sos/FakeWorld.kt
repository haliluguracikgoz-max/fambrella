package online.fambrella.alert.sos

import java.time.Instant
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestCoroutineScheduler
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import online.fambrella.alert.Moment
import online.fambrella.alert.sms.Phones
import online.fambrella.core.LocPoint
import online.fambrella.core.SmsRecipient
import online.fambrella.core.SosEnd
import online.fambrella.core.parseJsonObject
import online.fambrella.core.text
import online.fambrella.core.texts

/** A phone, its network and a server, as far as an SOS notices them. The clock is the one of the test. */
@OptIn(ExperimentalCoroutinesApi::class)
internal class FakeWorld(private val time: TestCoroutineScheduler, val scope: CoroutineScope) : SosWorld {
    lateinit var driver: SosDriver

    val zero: Instant = Instant.parse("2026-12-30T11:05:00Z")
    var boot = 1L
    var bootedAt = 0L

    var online = true
    var answer: (JsonObject) -> JsonElement? = { body -> sos(body.text("id")!!, """[{"memberId":"m1"},{"memberId":"m2"}]""") }
    var refuses = false

    /** What the phone network does with a message, by number of the try. Null: it never says. */
    var network: (phone: String, tries: Int) -> SosRecord.Sms.State? = { _, _ -> SosRecord.Sms.State.Sent }
    var smsMs = 2000L
    var findMs = 3000L
    var found: LocPoint? = null
    var known: LocPoint? = null
    override var direct = true
    override var radioOff = false
    var disk: String? = null
    var diskFull = false

    var setup = SosSetup(
        myName = "Ayşe",
        myIds = setOf("me"),
        loudRecipients = listOf(SmsRecipient("Kemal", "+90 555 000 00 06"), SmsRecipient("Mehmet", "+90 555 000 00 01"), SmsRecipient("Zeynep", "0555 000 00 02")),
        silentRecipients = listOf(SmsRecipient("Zeynep", "+90 555 000 00 02")),
        members = listOf(SosSetup.Member("m1", "Mehmet", "+90 555 000 00 01"), SosSetup.Member("m2", "Zeynep", "+90 555 000 00 02"), SosSetup.Member("m3", "Can", null)),
    )

    /** What happened, with the second in which it did. */
    val diary = mutableListOf<String>()
    val told = mutableListOf<JsonObject>()
    private var waiting: Pair<String, JsonObject>? = null
    private var ending: String? = null

    /** How long the end of an SOS takes to the server. */
    var endMs = 300L

    fun seconds(): Long = time.currentTime / 1000
    fun log(kind: String) = diary.filter { it.contains(kind) }

    /** Every SMS that was handed to the network. */
    fun texts() = diary.filter { Regex("^\\d+s SMS ").containsMatchIn(it) }
    fun note(what: String) {
        diary += "${seconds()}s $what"
    }

    override fun now() = Moment(boot, time.currentTime - bootedAt, zero.toEpochMilli() + time.currentTime)
    override fun time(): Instant = zero.plusMillis(time.currentTime)
    override fun setup() = setup
    override suspend fun load() = SosRecord.parse(disk?.let(::parseJsonObject))
    override suspend fun save(record: SosRecord?) {
        if (diskFull) throw java.io.IOException("full")
        disk = record?.toJson()?.toString()
    }

    override suspend fun tell(id: String, body: JsonObject) {
        waiting = id to body
        if (online) deliver()
    }

    /** The queue sends what waits, as soon as there is internet. */
    fun deliver() {
        val (id, body) = waiting ?: return
        waiting = null
        note("server hears ${body.text("kind")}${if (body["point"] is JsonObject) " with place" else ""}, SMS to ${body.texts("smsSentTo")}")
        told += body
        scope.launch {
            delay(300)
            if (refuses) driver.refused(id) else driver.answered(id, answer(body))
        }
    }

    override suspend fun tellEnd(id: String, knownAs: String, reason: SosEnd) {
        waiting = null
        note("end ${reason.id}" + if (knownAs == id) "" else " of $knownAs")
        ending = id
        scope.launch {
            delay(endMs)
            if (ending == id && online) note("over at the server")
            if (online) ending = null
        }
    }

    override suspend fun isTelling(id: String) = waiting?.first == id || ending == id
    override fun place() = known
    override suspend fun findPlace(): LocPoint? {
        delay(findMs)
        return found
    }

    override fun send(record: SosRecord, sms: SosRecord.Sms): Int {
        note("SMS ${sms.what} to ${sms.name.ifBlank { Phones.dialable(sms.phone) }}${if (record.point == null) " without place" else ""}")
        val state = network(sms.phone, sms.tries + 1) ?: return 1
        scope.launch {
            delay(smsMs)
            driver.smsResult(record.id, sms.key, state)
        }
        return 1
    }

    override fun awake(record: SosRecord?, againMs: Long?) = Unit

    fun point(at: Instant = time(), accuracy: Float = 12f) =
        LocPoint(at = at, lat = 41.0422, lng = 29.0083, accuracy = accuracy, source = "sos")

    fun sos(id: String, responses: String, more: String = ""): JsonElement =
        parseJsonObject("""{"items":[{"id":"$id","responses":$responses$more}]}""")!!
}
