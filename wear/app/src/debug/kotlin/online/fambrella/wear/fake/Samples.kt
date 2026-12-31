package online.fambrella.wear.fake

import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.jsonObject
import online.fambrella.watchlink.Action
import online.fambrella.watchlink.ActionKind
import online.fambrella.watchlink.Battery
import online.fambrella.watchlink.CheckinAskData
import online.fambrella.watchlink.Envelope
import online.fambrella.watchlink.Face
import online.fambrella.watchlink.Member
import online.fambrella.watchlink.MemberState
import online.fambrella.watchlink.MySos
import online.fambrella.watchlink.Notify
import online.fambrella.watchlink.Question
import online.fambrella.watchlink.Reach
import online.fambrella.watchlink.SirenStartData
import online.fambrella.watchlink.Sos
import online.fambrella.watchlink.SosEndData
import online.fambrella.watchlink.SosKind
import online.fambrella.watchlink.SosPerson
import online.fambrella.watchlink.SosStartData
import online.fambrella.watchlink.SosState
import online.fambrella.watchlink.Summary
import online.fambrella.watchlink.TimerDueData
import online.fambrella.watchlink.WatchLink
import online.fambrella.watchlink.toIso

/** So long the server offers the buttons of a question and of a safety timer. */
private const val BUTTONS_LIVE = 48 * 3_600_000L
private const val MINUTE = 60_000L
private const val HOUR = 60 * MINUTE

/** What phone and server write in the language of the wearer: the texts of `server/src/i18n`, filled in. */
private class Words(
    val ayse: String, val mehmet: String, val zeynep: String, val nermin: String, val kemal: String,
    val home: String, val work: String, val school: String, val away: String,
    val siren: String, val sirenNote: String,
    val sos: String, val crash: String, val crashBody: String, val silentTitle: String, val silentBody: String,
    val safe: String, val safeBody: String, val expired: String, val expiredBody: String, val ended: String, val endedBody: String,
    val howAreYou: String, val areYouOk: String, val asks: String, val asksNote: String, val waits: String, val quietToday: String,
    val help: String, val helpBody: String, val call: String,
    val noAnswer: String, val noAnswerBody: String, val settle: String,
    val timerDue: String, val timerBody: String, val more: String, val newEnd: String,
    val timerAlert: String, val timerAlertBody: String,
    val offline: String,
)

private val turkish = Words(
    "Ayşe", "Mehmet", "Zeynep", "Nermin", "Kemal", "Ev", "İş", "Okul", "Evden 1,2 km",
    "Mehmet sana sesleniyor", "Neredesin? Kapıdayım.",
    "Ayşe yardım istiyor", "Ayşe kaza geçirmiş olabilir", "Telefonu sert bir darbe algıladı, sonra yanıt gelmedi",
    "Arama, mesaj atma", "Ayşe sessiz SOS gönderdi. Bunu yalnızca bu bildirimi alanlar biliyor, acil yardım ekipleri dışında kimseye söyleme.",
    "Ayşe güvende", "SOS bitti, güvende olduğunu kendisi bildirdi.",
    "Ayşe güvende olduğunu bildirmedi", "SOS 12 saat sonra kendiliğinden kapandı. Haber almadıysan hemen ara.",
    "SOS bitti", "Mehmet sonlandırdı. Hâlâ yardıma ihtiyacın varsa yeniden başlat.",
    "Nasılsın?", "İyi misin?", "Ayşe soruyor", "Ayşe soruyor: “Eve vardın mı?”",
    "Ayşe 5 dakikadır yanıt bekliyor", "Bugün hiç hareket görmedik",
    "Nermin yardım istiyor", "“Yardım lazım” dedi", "Ara",
    "Nermin: telefonuna hâlâ ulaşılamıyor", "“İyi misin?” sorusuna 20 dakikadır yanıt yok. Telefonu kapalı ya da internetsiz olabilir.",
    "Konuştum, iyi",
    "Süre doldu", "“İyiyim” demezsen Mehmet ve Ayşe haber alacak.", "15 dakika daha", "Yeni bitiş saati 22:45.",
    "Mehmet yanıt vermiyor", "“Eve yürüyorum” için güvenlik sayacı doldu · Evden 1,2 km",
    "Telefonunun interneti yok. Bağlanınca gönderilecek.",
)
private val english = Words(
    "Ayşe", "Mehmet", "Zeynep", "Nermin", "Kemal", "Home", "Work", "School", "1.2 km from home",
    "Mehmet is calling for you", "Where are you? I’m at the door.",
    "Ayşe needs help", "Ayşe may have been in a crash", "Their phone felt a hard impact, and then nobody answered",
    "Don’t call, don’t text", "Ayşe sent a silent SOS. Only those who got this message know. Tell nobody except the emergency services.",
    "Ayşe is safe", "The SOS is over. They confirmed it themselves.",
    "Ayşe hasn’t confirmed being safe", "The SOS closed by itself after 12 hours. If you haven’t heard from them, call now.",
    "SOS over", "Mehmet ended it. If you still need help, start it again.",
    "How are you?", "Are you OK?", "Ayşe is asking", "Ayşe is asking: “Did you get home?”",
    "Ayşe has been waiting for 5 minutes", "We haven’t seen any activity today",
    "Nermin needs help", "They said “I need help”", "Call",
    "Nermin: phone still can’t be reached", "No answer to “Are you OK?” for 20 minutes. Their phone may be off or offline.",
    "We talked, all is well",
    "Time’s up", "If you don’t say “I’m OK”, Mehmet and Ayşe will be told.", "15 more minutes", "The new end is 22:45.",
    "Mehmet isn’t answering", "Their safety timer for “Walking home” ran out · 1.2 km from home",
    "Your phone is offline. It’ll be sent later.",
)
private val german = Words(
    "Ayşe", "Mehmet", "Zeynep", "Nermin", "Kemal", "Zuhause", "Arbeit", "Schule", "1,2\u00A0km von zu Hause",
    "Mehmet ruft nach dir", "Wo bist du? Ich stehe vor der Tür.",
    "Ayşe braucht Hilfe", "Ayşe hatte vielleicht einen Unfall", "Das Handy hat einen harten Stoß gespürt, danach kam keine Antwort",
    "Nicht anrufen, nicht schreiben", "Ayşe hat ein stilles SOS gestartet. Nur wer diese Nachricht bekommt, weiß davon. Sag es niemandem außer Polizei und Rettungsdienst.",
    "Ayşe ist in Sicherheit", "Das SOS ist beendet. Die Person selbst hat Entwarnung gegeben.",
    "Ayşe hat keine Entwarnung gegeben",
    "Das SOS hat sich nach 12 Stunden von selbst beendet. Wenn du noch nichts gehört hast, ruf jetzt an.",
    "SOS beendet", "Mehmet hat es beendet. Wenn du noch Hilfe brauchst, starte es neu.",
    "Alles gut?", "Geht’s dir gut?", "Ayşe fragt", "Ayşe fragt: „Bist du gut angekommen?“",
    "Ayşe wartet seit 5 Minuten auf deine Antwort", "Heute haben wir noch keine Bewegung bemerkt",
    "Nermin braucht Hilfe", "„Ich brauche Hilfe“", "Anrufen",
    "Nermin: Handy immer noch nicht erreichbar",
    "Auf „Geht’s dir gut?“ kam seit 20 Minuten keine Antwort. Vielleicht ist das Handy aus oder ohne Internet.", "Gesprochen, alles gut",
    "Dein Timer ist abgelaufen", "Tippe auf „Mir geht’s gut“, sonst geben wir Mehmet und Ayşe Bescheid.", "15 Minuten länger",
    "Der Timer läuft jetzt bis 22:45 Uhr.",
    "Mehmet antwortet nicht", "Der Sicherheits-Timer für „Heimweg zu Fuß“ ist abgelaufen · 1,2\u00A0km von zu Hause",
    "Wird gesendet, sobald dein Handy online ist.",
)
private val french = Words(
    "Ayşe", "Mehmet", "Zeynep", "Nermin", "Kemal", "Maison", "Travail", "École", "À 1,2 km de la maison",
    "Mehmet vous cherche", "Tu es où ? Je suis à la porte.",
    "Ayşe a besoin d’aide", "Ayşe a peut-être eu un accident", "Son téléphone a détecté un choc violent, puis personne n’a répondu",
    "Ne l’appelez pas, ne lui écrivez pas",
    "Ayşe a envoyé un SOS silencieux. Seules les personnes qui ont reçu ce message le savent. À part les secours, n’en parlez à personne.",
    "Ayşe est en sécurité", "Son message\u00A0: «\u00A0Je suis en sécurité\u00A0». Le SOS est terminé.",
    "Ayşe n’a pas confirmé que tout va bien",
    "Le SOS s’est arrêté tout seul au bout de 12\u00A0heures. Si vous n’avez pas de nouvelles, appelez maintenant.",
    "SOS terminé", "Mehmet a arrêté votre SOS. Si vous avez encore besoin d’aide, relancez-le.",
    "Ça va\u00A0?", "Tout va bien\u00A0?", "Ayşe demande de vos nouvelles",
    "Ayşe vous demande\u00A0: «\u00A0Tu es bien rentrée ?\u00A0»",
    "Ayşe attend votre réponse depuis 5 minutes", "Nous n’avons vu aucune activité aujourd’hui",
    "Nermin a besoin d’aide", "Son message\u00A0: «\u00A0J’ai besoin d’aide\u00A0»", "Appeler",
    "Nermin\u00A0: téléphone toujours injoignable",
    "Pas de réponse à «\u00A0Tout va bien\u00A0?\u00A0» depuis 20 minutes. Son téléphone est peut-être éteint ou hors ligne.",
    "On s’est parlé, tout va bien",
    "Temps écoulé", "Dites «\u00A0Je vais bien\u00A0», sinon nous préviendrons Mehmet et Ayşe.", "15 min de plus",
    "Nouvelle heure de fin\u00A0: 22:45.",
    "Mehmet ne répond pas", "Son minuteur de sécurité «\u00A0Retour à pied\u00A0» est arrivé à zéro · À 1,2 km de la maison",
    "Votre téléphone est hors ligne. L’envoi se fera plus tard.",
)
private val spanish = Words(
    "Ayşe", "Mehmet", "Zeynep", "Nermin", "Kemal", "Casa", "Trabajo", "Escuela", "A 1,2\u00A0km de casa",
    "Mehmet te está buscando", "¿Dónde estás? Estoy en la puerta.",
    "Ayşe necesita ayuda", "Posible accidente de Ayşe", "Su teléfono detectó un golpe fuerte y después nadie respondió",
    "No llames a su teléfono ni le escribas",
    "Ayşe envió un SOS silencioso. Solo lo saben quienes recibieron este aviso. No se lo digas a nadie, salvo a los servicios de emergencia.",
    "Ayşe está a salvo", "El SOS terminó. Lo confirmó personalmente.",
    "No sabemos si Ayşe está a salvo", "El SOS se cerró automáticamente después de 12\u00A0horas. Si no tienes noticias, llama ahora.",
    "SOS terminado", "Mehmet lo terminó. Si aún necesitas ayuda, inícialo de nuevo.",
    "¿Cómo estás?", "¿Estás bien?", "Te lo pregunta Ayşe", "Ayşe: «¿Ya llegaste a casa?»",
    "Ayşe espera tu respuesta desde hace 5\u00A0minutos", "Hoy no vemos actividad",
    "Nermin necesita ayuda", "Dice: «Necesito ayuda»", "Llamar",
    "Nermin: teléfono aún sin señal",
    "Sin respuesta a «¿Estás bien?» desde hace 20\u00A0minutos. Puede que el teléfono esté apagado o sin internet.",
    "Hablamos y todo bien",
    "Se acabó el tiempo", "Si no dices «Estoy bien», avisaremos a Mehmet y Ayşe.", "15\u00A0min más", "Nueva hora límite: 22:45.",
    "Mehmet no responde", "Se acabó el tiempo de su temporizador de seguridad: «Voy a casa a pie» · A 1,2\u00A0km de casa",
    "Tu teléfono no tiene conexión. Se enviará en cuanto vuelva.",
)
private val portuguese = Words(
    "Ayşe", "Mehmet", "Zeynep", "Nermin", "Kemal", "Casa", "Trabalho", "Escola", "A 1,2 km de casa",
    "Mehmet está chamando você", "Cadê você? Estou na porta.",
    "Ayşe precisa de ajuda", "Ayşe pode ter sofrido um acidente", "O celular sentiu um impacto forte, e depois ninguém respondeu",
    "Não ligue nem mande mensagem", "Ayşe está pedindo ajuda em silêncio. Só quem recebeu este aviso sabe disso. Não conte a ninguém, só à polícia ou à ambulância.",
    "Ayşe está em segurança", "O SOS terminou. A própria pessoa confirmou.",
    "Ayşe não confirmou que está em segurança",
    "O SOS foi encerrado automaticamente depois de 12 horas. Se você ainda não teve notícias, ligue agora.",
    "SOS encerrado", "Mehmet encerrou o SOS. Se ainda precisar de ajuda, toque no SOS de novo.",
    "Tudo bem?", "Você está bem?", "Ayşe quer saber", "Ayşe pergunta: “Já chegou em casa?”",
    "Ayşe espera sua resposta há 5 minutos", "Não notamos nenhuma atividade hoje",
    "Nermin precisa de ajuda", "Disse “Preciso de ajuda”", "Ligar",
    "Nermin: celular continua sem contato",
    "Sem resposta a “Você está bem?” há 20 minutos. O celular pode estar desligado ou sem internet.", "Já falamos, está tudo bem",
    "O tempo acabou", "Se você não disser “Estou bem”, vamos avisar Mehmet e Ayşe.", "Mais 15 minutos", "Agora termina às 22:45.",
    "Mehmet não responde", "O temporizador de segurança para “Voltando a pé” chegou ao fim · A 1,2 km de casa",
    "Seu celular está sem conexão. Vamos enviar assim que ela voltar.",
)
private val arabic = Words(
    "عائشة", "محمد", "زينب", "نرمين", "كمال", "المنزل", "العمل", "المدرسة", "على بعد 1.2 كم من البيت",
    "صفّارة من \u2068محمد\u2069", "أين أنت؟ أنا عند الباب.",
    "\u2068عائشة\u2069 بحاجة إلى مساعدة", "حادث محتمل: \u2068عائشة\u2069", "رصد الهاتف صدمة قوية، ثم لم يصل أي ردّ",
    "لا تتصل ولا ترسل رسالة", "استغاثة صامتة من \u2068عائشة\u2069. لا يعرف بها إلا من وصل إليه هذا التنبيه. لا تخبر أحدًا غير الشرطة أو الإسعاف.",
    "\u2068عائشة\u2069 بأمان", "انتهى النداء، والتأكيد وصل من الشخص نفسه.",
    "لم تصل كلمة «أنا بأمان» من \u2068عائشة\u2069", "أُغلق النداء تلقائيًا بعد 12 ساعة. إذا لم يصلك أي خبر، فاتصل الآن.",
    "انتهى نداء الاستغاثة", "أُنهي من هاتف \u2068محمد\u2069. إذا ما زلت بحاجة إلى مساعدة، فابدأه من جديد.",
    "كيف حالك؟", "هل أنت بخير؟", "سؤال من \u2068عائشة\u2069", "\u2068عائشة\u2069: «\u2068هل وصلت إلى المنزل؟\u2069»",
    "\u2068عائشة\u2069 بانتظار ردّك منذ 5 دقائق", "لم نلحظ أي حركة اليوم",
    "\u2068نرمين\u2069 بحاجة إلى مساعدة", "«أحتاج إلى مساعدة»", "اتصال",
    "\u2068نرمين\u2069: الهاتف ما زال لا يستجيب", "لا ردّ على سؤال «هل أنت بخير؟» منذ 20 دقيقة. قد يكون الهاتف مغلقًا أو بلا إنترنت.",
    "تحدّثنا، وكل شيء بخير",
    "انتهى الوقت", "إن لم نسمع منك «أنا بخير»، فسنخبر \u2068محمد\u2069 و\u2068عائشة\u2069.", "15 دقيقة إضافية",
    "وقت الانتهاء الجديد: 22:45.",
    "لا ردّ من \u2068محمد\u2069", "انتهى مؤقّت الأمان: «\u2068المشي إلى المنزل\u2069» · على بعد 1.2 كم من البيت",
    "هاتفك بلا إنترنت. سيتم الإرسال لاحقًا.",
)

/** A family that does not exist, as Zeynep's phone would describe it at the moment [now]. Can keeps his Latin letters everywhere. */
class Samples(val lang: String, val now: Long, private val turn: String = "1") {
    private val words = when (lang) {
        "tr" -> turkish
        "de" -> german
        "fr" -> french
        "es" -> spanish
        "pt" -> portuguese
        "ar" -> arabic
        else -> english
    }

    private fun member(
        id: String, name: String, color: Int, state: MemberState, place: String?, sinceMs: Long?, battery: Battery?, seenMs: Long = MINUTE,
    ) = Member(id, name, color, null, state, place, sinceMs?.let { (now - it).toIso() }, (now - seenMs).toIso(), battery, "+90555000000$color")

    // Each with the colour they have in the pictures of the phone app.
    private val me = member("m-zeynep", words.zeynep, 4, MemberState.OK, words.home, HOUR, Battery(81))
    private val ayse = member("m-ayse", words.ayse, 2, MemberState.OK, words.home, 2 * HOUR + 4 * MINUTE, Battery(76))
    private val mehmet = member("m-mehmet", words.mehmet, 5, MemberState.OK, words.work, 4 * HOUR + 40 * MINUTE, Battery(58, charging = true))
    private val can = member("m-can", "Can", 7, MemberState.OK, words.school, 35 * MINUTE, Battery(64))
    private val nermin = member("m-nermin", words.nermin, 1, MemberState.OK, words.home, 73 * HOUR, Battery(92))
    private val kemal = member("m-kemal", words.kemal, 6, MemberState.HIDDEN, null, null, null)

    val fine = Summary(
        updatedAt = (now - 20_000).toIso(), lang = lang, emergencyNumber = "112", familyId = "f-1", familyName = "Yıldız",
        meId = me.memberId, members = listOf(me, ayse, mehmet, can, nermin, kemal),
    )

    val trouble = fine.copy(
        members = listOf(
            me, ayse,
            mehmet.copy(state = MemberState.UNREACHABLE, lastSeenAt = (now - 40 * MINUTE).toIso()),
            can.copy(state = MemberState.OFF, battery = Battery(3), lastSeenAt = (now - 50 * MINUTE).toIso(), since = (now - 3 * HOUR).toIso()),
            nermin.copy(state = MemberState.LOW_BATTERY, battery = Battery(8)),
            kemal,
        ),
    )

    /** Mehmet has switched the protection off for a while. */
    val paused = fine.copy(
        members = listOf(me, ayse, mehmet.copy(state = MemberState.PAUSED, placeName = null, since = null, battery = null), can, nermin, kemal),
    )

    /** The wearer has. The phone hears nothing from the server meanwhile. */
    val myPause = fine.copy(
        updatedAt = (now - 25 * MINUTE).toIso(), members = listOf(me.copy(state = MemberState.PAUSED), ayse, mehmet, can, nermin, kemal),
    )

    val asking = fine.copy(question = Question("c-$turn", ayse.memberId, ayse.name, (now - 2 * MINUTE).toIso(), "tok-ok", "tok-help"))

    /** Nobody in particular asks: nothing has moved for a long time. */
    val wondering = fine.copy(question = Question("c-$turn", askedAt = (now - 2 * MINUTE).toIso(), okToken = "tok-ok", helpToken = "tok-help"))

    val alone = fine.copy(members = listOf(me))

    val old = trouble.copy(updatedAt = (now - 2 * HOUR - 10 * MINUTE).toIso())

    val signedOut = Summary(now.toIso(), lang, signedIn = false)

    /** The licence of the wearer is over. The phone then says nothing about the family. */
    val off = Summary((now - 20_000).toIso(), lang, emergencyNumber = "112", off = true)

    /** And an SOS would reach nobody. */
    val closed = off.copy(alarms = false)

    /** Mehmet's is. */
    val memberOff = paused.copy(members = paused.members.map { if (it.memberId == mehmet.memberId) it.copy(off = true) else it })

    /** A silent one shows only in `sos`: everything else stays as if nothing had happened. */
    fun ayseCalls(kind: SosKind = SosKind.SOS) = fine.copy(
        members = if (kind == SosKind.SILENT) fine.members
        else listOf(me, ayse.copy(state = MemberState.SOS, placeName = null, since = null), mehmet, can, nermin, kemal),
        sos = listOf(Sos("s-$turn", ayse.memberId, ayse.name, kind, (now - MINUTE).toIso())),
    )

    /** How far the wearer's own call for help has got, step by step. */
    fun mine(id: String, kind: SosKind, step: Int): MySos {
        val reach = listOf(
            listOf(Reach.UNREACHED, Reach.UNREACHED, Reach.UNREACHED),
            listOf(Reach.REACHED, Reach.REACHED, Reach.UNREACHED),
            listOf(Reach.SEEN, Reach.REACHED, Reach.UNREACHED),
            listOf(Reach.COMING, Reach.SEEN, Reach.SMS),
        )
        val people = if (step < 2) emptyList() else listOf(mehmet, ayse, can).zip(reach[(step - 1).coerceAtMost(3)]) { m, r -> SosPerson(m.memberId, m.name, r) }
        return MySos(id, kind, now.toIso(), if (step < 1) SosState.SENDING else SosState.SENT, people)
    }

    // ---- alerts ----

    /** [from] null: the umbrella itself asks, and the envelope has no face. */
    private inline fun <reified T> envelope(
        type: String, from: Member?, title: String, body: String?, tag: String, lasts: Long, data: T, critical: Boolean = true,
        link: String = "fambrella://home", sound: String? = null, actions: List<Action> = emptyList(), about: Member? = from,
    ) = Envelope(
        id = "e-$tag-$turn", type = type, at = now.toIso(), expiresAt = (now + lasts).toIso(), memberId = about?.memberId,
        priority = if (critical) "critical" else "high",
        notify = Notify(title, body, "$tag:$turn", link, sound, from?.let { Face(it.name, it.colorIndex) }, actions),
        data = WatchLink.json.encodeToJsonElement(data).jsonObject,
    )

    fun siren(withNote: Boolean = true) = envelope(
        Envelope.SIREN_START, mehmet, words.siren, words.sirenNote.takeIf { withNote }, "siren", MINUTE,
        SirenStartData("r-$turn", mehmet.name, words.sirenNote.takeIf { withNote }, 60, "tok-siren"),
    )

    fun sos() = call(SosKind.SOS, words.sos, words.away)

    /** Her phone has felt an impact, and she has not answered it. */
    fun crash() = call(SosKind.CRASH, words.crash, "${words.away} · ${words.crashBody}")

    private fun call(kind: SosKind, title: String, body: String) = envelope(
        Envelope.SOS_START, ayse, title, body, "sos", 12 * HOUR, link = "fambrella://sos/s-$turn?family=f-1",
        data = SosStartData(
            "s-$turn", ayse.name, ayse.phone, kind, place = words.away, startedAt = now.toIso(), alertedAt = now.toIso(),
            comingToken = "tok-coming", seenToken = "tok-seen",
        ),
    )

    /** [near]: the wearer is so close that a sound could give Ayşe away. */
    fun silentSos(near: Boolean = false) = envelope(
        Envelope.SOS_START, ayse, words.silentTitle, words.silentBody, "sos", 12 * HOUR, link = "fambrella://sos/s-$turn?family=f-1",
        sound = if (near) "none" else "urgent",
        data = SosStartData(
            "s-$turn", ayse.name, kind = SosKind.SILENT, quiet = near, place = words.away, startedAt = now.toIso(), alertedAt = now.toIso(),
            comingToken = "tok-coming", seenToken = "tok-seen",
        ),
    )

    fun safe() = envelope(
        Envelope.SOS_END, ayse, words.safe, words.safeBody, "sos", HOUR, SosEndData("s-$turn", "safe", ayse.memberId), critical = false,
    )

    /** Nobody has ended it for twelve hours. That is no good news. */
    fun expired() = envelope(
        Envelope.SOS_END, ayse, words.expired, words.expiredBody, "sos", 12 * HOUR, SosEndData("s-$turn", "expired"), critical = false,
    )

    /** Somebody else has ended the wearer's own SOS. */
    fun endedForMe() = envelope(
        Envelope.SOS_END, null, words.ended, words.endedBody, "my-sos", 12 * HOUR, SosEndData("s-$turn", "helped", mehmet.memberId),
        critical = false, about = me,
    )

    /** [note]: with a few words of her own. */
    fun checkin(level: Int, note: Boolean = false) = envelope(
        Envelope.CHECKIN_ASK, ayse, if (level > 1) words.areYouOk else words.howAreYou,
        if (level > 1) words.waits else if (note) words.asksNote else words.asks, "checkin", BUTTONS_LIVE,
        CheckinAskData("c-$turn", level, "tok-ok", "tok-help"), critical = level > 1,
    )

    fun wondering() = envelope(
        Envelope.CHECKIN_ASK, null, words.areYouOk, words.quietToday, "checkin", BUTTONS_LIVE,
        CheckinAskData("c-$turn", 1, "tok-ok", "tok-help"), critical = false,
    )

    /** "Yardım lazım" of somebody else: nothing but the words and buttons of the server. */
    fun help() = envelope(
        "checkin.help", nermin, words.help, words.helpBody, "help", 12 * HOUR, mapOf("checkinId" to "c-2", "memberId" to nermin.memberId),
        link = "fambrella://checkins/c-2?family=f-1", actions = listOf(Action("call", words.call, ActionKind.DIAL, phone = nermin.phone)),
    )

    /** Nermin has not answered for twenty minutes, and her phone is silent as well. The longest words the server has. */
    fun unanswered() = envelope(
        "checkin.unanswered", nermin, words.noAnswer, words.noAnswerBody, "news", 12 * HOUR,
        mapOf("checkinId" to "c-3", "memberId" to nermin.memberId), link = "fambrella://checkins/c-3?family=f-1",
        actions = listOf(
            Action("call", words.call, ActionKind.DIAL, phone = nermin.phone),
            Action("settle", words.settle, ActionKind.SERVER, token = "tok-settle"),
        ),
    )

    /** Somebody else's safety timer has run out, and they do not answer. */
    fun timerOver() = envelope(
        "timer.alert", mehmet, words.timerAlert, words.timerAlertBody, "timer-alert", 12 * HOUR,
        mapOf("timerId" to "t-2", "memberId" to mehmet.memberId, "name" to mehmet.name, "phone" to mehmet.phone),
        link = "fambrella://timers/t-2?family=f-1", actions = listOf(Action("call", words.call, ActionKind.DIAL, phone = mehmet.phone)),
    )

    fun timer() = envelope(
        Envelope.TIMER_DUE, null, words.timerDue, words.timerBody, "timer", BUTTONS_LIVE,
        TimerDueData("t-$turn", "tok-timer", 120, listOf(mehmet.memberId, ayse.memberId)),
        actions = listOf(
            Action("ok", "OK", ActionKind.SERVER, token = "tok-timer"),
            Action("more", words.more, ActionKind.SERVER, token = MORE),
        ),
    )

    /** What the server says to "15 dakika daha". */
    val newEnd get() = words.newEnd

    /** What the phone says when it has something and cannot send it yet. */
    val offline get() = words.offline

    companion object {
        const val MORE = "tok-more"
    }
}
