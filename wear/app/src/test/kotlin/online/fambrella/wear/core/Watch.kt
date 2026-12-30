package online.fambrella.wear.core

import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import online.fambrella.watchlink.Envelope
import online.fambrella.watchlink.Member
import online.fambrella.watchlink.MemberState
import online.fambrella.watchlink.MySos
import online.fambrella.watchlink.Question
import online.fambrella.watchlink.Result
import online.fambrella.watchlink.Sos
import online.fambrella.watchlink.SosKind
import online.fambrella.watchlink.SosPerson
import online.fambrella.watchlink.SosState
import online.fambrella.watchlink.Summary
import online.fambrella.watchlink.WatchLink
import online.fambrella.watchlink.toIso
import org.junit.Assert.assertTrue

/** A watch on the test bench: it takes events, keeps the time and writes down everything it wants to do. */
class Watch(var phone: Phone = Phone.CONNECTED) {
    data class Sent(val path: String, val requestId: String, val json: String) {
        operator fun get(field: String): String = WatchLink.json.parseToJsonElement(json).jsonObject.getValue(field).jsonPrimitive.content
    }

    private var ids = 0
    private val reducer = Reducer { "id-${++ids}" }
    var now = 1_798_621_860_000L
    var state = WatchState()
    val sent = mutableListOf<Sent>()
    val felt = mutableListOf<Feel>()

    init {
        on(Event.PhoneChanged(phone))
    }

    fun on(event: Event): Watch = apply {
        val step = reducer.step(state, event, now)
        state = step.state
        for (effect in step.effects) when (effect) {
            is Effect.Buzz -> felt += effect.feel
            is Effect.Send -> {
                sent += Sent(effect.path, effect.requestId, effect.json)
                // What the Data Layer reports: the message has left, or nobody was there to take it.
                on(Event.Sent(effect.requestId, left = phone == Phone.CONNECTED))
            }
        }
    }

    /** Lets time pass, waking up exactly when the watch asked to be woken. */
    fun pass(ms: Long): Watch = apply {
        val end = now + ms
        var turns = 0
        while (true) {
            val wake = Reducer.nextWake(state) ?: break
            if (wake > end) break
            assertTrue("the watch never sleeps", ++turns < 5_000)
            now = maxOf(now, wake)
            on(Event.Tick)
        }
        now = end
    }

    fun phoneIs(new: Phone): Watch = apply { phone = new; on(Event.PhoneChanged(new)) }

    fun answer(ok: Boolean = true, message: String? = null, to: Sent = sent.last()): Watch =
        on(Event.ResultArrived(Result(to.requestId, ok, message)))

    fun summary(
        question: Question? = null,
        sos: List<Sos> = emptyList(),
        mySos: MySos? = null,
        signedIn: Boolean = true,
        members: List<Member> = listOf(Member("m-ayse", "Ayşe", state = MemberState.OK), Member("m-me", "Zeynep")),
    ): Watch = on(
        Event.SummaryArrived(
            if (signedIn) Summary(now.toIso(), lang = "tr", meId = "m-me", members = members, question = question, sos = sos, mySos = mySos)
            else Summary(now.toIso(), lang = "tr", signedIn = false),
        ),
    )

    fun mine(id: String, kind: SosKind = SosKind.SOS, state: SosState = SosState.SENT, vararg people: SosPerson) =
        MySos(id, kind, now.toIso(), state, people.toList())

    fun question(id: String = "c-1") = Question(id, "Ayşe", now.toIso(), "ok-$id", "help-$id")

    fun alert(json: String): Watch = on(Event.AlertArrived(WatchLink.decode<Envelope>(json.encodeToByteArray())!!))

    fun siren(id: String = "e-siren", ringSec: Int = 60) = alert(
        """{"id":"$id","type":"siren.start","memberId":"m-mehmet","at":"${now.toIso()}",
        "notify":{"title":"Mehmet sana ulaşmaya çalışıyor","body":"Neredesin?","tag":"siren:12","link":"/home","face":{"name":"Mehmet","colorIndex":5}},
        "data":{"sirenId":"12","fromName":"Mehmet","message":"Neredesin?","ringSec":$ringSec,"answerToken":"tok-siren"}}""",
    )

    fun sosFrom(name: String = "Ayşe", id: String = "s-9", kind: String = "sos") = alert(
        """{"id":"e-$id","type":"sos.start","memberId":"m-ayse","at":"${now.toIso()}","expiresAt":"${(now + 12 * 3_600_000L).toIso()}",
        "notify":{"title":"$name: SOS","body":"Moda Sahili yakınında","tag":"sos:$id","link":"/sos/$id"},
        "data":{"sosId":"$id","name":"$name","phone":"+905550000001","kind":"$kind","comingToken":"tok-coming","seenToken":"tok-seen"}}""",
    )

    fun sosOver(id: String = "s-9") = alert(
        """{"id":"e-end-$id","type":"sos.end","memberId":"m-ayse","at":"${now.toIso()}",
        "notify":{"title":"Ayşe güvende","body":"SOS bitti.","tag":"sos:$id"},"data":{"sosId":"$id","reason":"safe"}}""",
    )

    fun checkin(id: String = "c-1", level: Int = 1, envelope: String = "e-$id-$level") = alert(
        """{"id":"$envelope","type":"checkin.ask","memberId":"m-ayse","at":"${now.toIso()}","expiresAt":"${(now + 30 * 60_000L).toIso()}",
        "notify":{"title":"Ayşe","body":"Nasılsın?","tag":"checkin:$id"},
        "data":{"checkinId":"$id","level":$level,"okToken":"ok-$id","helpToken":"help-$id"}}""",
    )

    fun timer(startedAgo: Long = 0) = alert(
        """{"id":"e-timer","type":"timer.due","memberId":"m-me","at":"${(now - startedAgo).toIso()}",
        "notify":{"title":"Süre doldu","body":"Eve yürüyüş","tag":"timer:5"},"data":{"timerId":"5","okToken":"tok-timer","graceSec":120}}""",
    )
}
