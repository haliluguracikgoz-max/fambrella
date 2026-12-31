package online.fambrella.alert.card

import online.fambrella.alert.Moment
import online.fambrella.alert.board.Alert
import online.fambrella.core.Envelope
import online.fambrella.core.SummaryMember
import online.fambrella.core.parseJsonObject

/** A family and its emergencies, as the server sends them. */
internal object Samples {
    /** 21:41 in Istanbul. */
    const val WALL = 1_798_656_060_000L

    fun now(elapsedMs: Long) = Moment(1, elapsedMs, WALL)

    val members = listOf(
        member("m-ayse", "Ayşe", 2, "+90 555 000 00 01"),
        member("m-mehmet", "Mehmet", 5, "+90 555 000 00 02"),
        member("m-can", "Can", 7, null),
        member("m-nermin", "Nermin", 1, "+90 555 000 00 04"),
        member("m-kemal", "Kemal", 6, "+90 555 000 00 05"),
    )

    private fun member(id: String, name: String, color: Int, phone: String?) = SummaryMember.parse(
        parseJsonObject("""{"memberId":"$id","name":"$name","colorIndex":$color,"phone":${phone?.let { "\"$it\"" }}}""")!!,
    )!!

    private fun face(name: String, color: Int) = """{"name":"$name","colorIndex":$color,"photoUrl":null}"""

    fun envelope(type: String, title: String, body: String, face: String?, data: String, actions: String = "[]", member: String = "m-zeynep") = Envelope.parse(
        """{"v":1,"id":"e-$type","type":"$type","priority":"critical","memberId":"$member","at":"2026-12-30T18:41:00.000Z",
           "notify":{"channel":"sos","title":"$title","body":"$body","tag":"t-$type","link":"/sos/s-1","sound":"urgent","face":$face,"actions":$actions},
           "data":$data}""",
    )!!

    fun sos(title: String = "Zeynep yardım istiyor", more: String = "\"place\":\"Okul\"") = envelope(
        "sos.start", title, "Okul, şimdi", face("Zeynep", 4),
        """{"sosId":"s-1","name":"Zeynep","phone":"+90 555 000 00 03","kind":"sos","quiet":false,"startedAt":"2026-12-30T18:41:00.000Z",
            "point":{"at":"2026-12-30T18:41:00.000Z","lat":41.0422,"lng":29.0083,"accuracy":12},"comingToken":"c","seenToken":"s",$more}""",
    )

    fun silent(
        title: String = "Arama, mesaj atma",
        body: String = "Zeynep sessiz SOS gönderdi. Bunu yalnızca bu bildirimi alanlar biliyor, acil yardım ekipleri dışında kimseye söyleme.",
    ) = envelope(
        "sos.start", title, body, face("Zeynep", 4),
        """{"sosId":"s-2","name":"Zeynep","phone":null,"kind":"silent","quiet":false,"startedAt":"2026-12-30T18:41:00.000Z","comingToken":"c","seenToken":"s"}""",
    )

    fun siren(title: String = "Ayşe sana sesleniyor", message: String = "Beni ara") = envelope(
        "siren.start", title, message, face("Ayşe", 2), """{"sirenId":"r-1","round":1,"fromName":"Ayşe","message":"$message","ringSec":60,"answerToken":"a"}""", member = "m-ayse",
    )

    fun question(title: String = "İyi misin?", body: String = "Ayşe 5 dakikadır yanıt bekliyor", face: String? = face("Ayşe", 2)) =
        envelope("checkin.ask", title, body, face, """{"checkinId":"c-1","level":2,"okToken":"o","helpToken":"h"}""")

    fun due(extra: String = "15 dakika daha", ok: String = "İyiyim") = envelope(
        "timer.due", "Güvenlik sayacı doldu", "İyi olduğunu bildir", null, """{"timerId":"t-1","okToken":"o","graceSec":120,"people":["m-mehmet","m-nermin"]}""",
        """[{"id":"ok","label":"$ok","kind":"server","token":"o"},{"id":"more","label":"$extra","kind":"server","token":"m"}]""",
    )

    fun timer() = envelope(
        "timer.alert", "Zeynep eve varmadı", "Güvenlik sayacı doldu, yanıt vermiyor", face("Zeynep", 4),
        """{"timerId":"t-1","memberId":"m-zeynep","name":"Zeynep","phone":"+90 555 000 00 03","place":null,"startedAt":"2026-12-30T18:11:00.000Z"}""",
        """[{"id":"call","label":"Ara","kind":"dial","phone":"+90 555 000 00 03"}]""",
    )

    fun help() = envelope(
        "checkin.help", "Nermin yardım istiyor", "İyi misin sorusuna yanıtı", face("Nermin", 1), "{}",
        """[{"id":"call","label":"Ara","kind":"dial","phone":"+90 555 000 00 04"}]""",
    )

    fun alert(envelope: Envelope, now: Moment): Alert = Alert.of(envelope, now)!!
}
