package online.fambrella.wear

import android.content.Context
import android.util.Log
import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.add
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import online.fambrella.core.Action
import online.fambrella.core.ActivityKind
import online.fambrella.core.Delivery
import online.fambrella.core.Envelope
import online.fambrella.core.FbCoreApi
import online.fambrella.core.SosEnd
import online.fambrella.core.SosKind
import online.fambrella.core.bool
import online.fambrella.core.isSignedIn
import online.fambrella.core.parseJsonObject
import online.fambrella.core.text
import online.fambrella.core.texts
import online.fambrella.core.time
import online.fambrella.watchlink.Result
import online.fambrella.watchlink.WatchLink
import online.fambrella.watchlink.helpSosId

/**
 * Does what the watch asks for and says what became of it. The watch waits 8 seconds, so nothing here takes longer
 * than about 6. "Yes" means that this phone has it and will see it through.
 */
internal class Requests(
    private val context: Context,
    private val core: FbCoreApi,
    private val summary: SummaryPost,
    private val alerts: AlertPost,
    private val sos: WatchSos,
    private val ok: WatchOk,
    private val opener: Opener,
    private val clock: WatchClock,
) {
    /** Handles one message. [reply] is called once, or never when the message is none of ours. */
    suspend fun handle(path: String, bytes: ByteArray, reply: suspend (Result) -> Unit) {
        // Read by hand: a newer watch may say more than this version knows, and a call for help must not fail over that.
        val message = parseJsonObject(bytes.decodeToString()) ?: return
        val token = message.text("token")
        val alert = token?.let { alerts.answeredBy(it) }
        alerts.answering(alert) {
            val end = try {
                does(path, message, token, alert) ?: return
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.w("fb_wear", "$path: ${e.javaClass.simpleName}")
                NO
            }
            reply(Result(message.text("requestId") ?: return, end.ok, end.message))
        }
    }

    private class End(val ok: Boolean, val message: String? = null)

    private suspend fun does(path: String, message: JsonObject, token: String?, alert: Envelope?): End? {
        if (path == WatchLink.SOS_START) return startSos(message)
        core.awaitReady()
        val touchedAt = message.time("touchedAt")?.also { touched(path, it) }
        return when (path) {
            WatchLink.REFRESH -> yesIf(summary.refresh())
            WatchLink.OK -> notOff { touchedAt?.let { came(ok.say(it, ANSWER)) } ?: NO }
            WatchLink.ASK -> notOff { ask(message.text("requestId"), message.text("memberId")) }
            WatchLink.ANSWER -> signedIn { answer(token, alert, harmless = alert != null || token in harmless(), touchedAt != null) }
            WatchLink.SIREN_ANSWER -> {
                // One we do not know rings all the same.
                if (alert == null && touchedAt != null) core.ports.alert?.stopSound()
                signedIn { answer(token, alert, harmless = true, touchedAt != null) }
            }
            WatchLink.SOS_END -> endSos(message)
            WatchLink.OPEN -> open(message.text("link"))
            else -> null
        }
    }

    /**
     * Whoever touches their watch is well enough to do that. But a watch also asks and answers by itself, and somebody who
     * lies on the floor must not count as active because of that. So the watch has to say that it was a touch, and when.
     */
    private fun touched(path: String, touchedAt: Instant) {
        val kind = when (path) {
            WatchLink.ASK, WatchLink.OPEN -> ActivityKind.App
            WatchLink.OK, WatchLink.ANSWER, WatchLink.SIREN_ANSWER -> ActivityKind.Answer
            else -> return
        }
        // A time that lies ahead would hide that nothing moves until then.
        core.reportActivity(kind, minOf(clock.fromWatch(touchedAt), core.now()))
    }

    private suspend fun startSos(message: JsonObject): End {
        val id = message.text("id") ?: return NO
        // Reading what is stored must not hold up a call for help.
        val ready = withTimeoutOrNull(READY_MS) { core.awaitReady() } != null
        // One that is running goes on after signing out, and can still become loud.
        if (ready && core.ports.alert?.sos?.value == null) {
            if (!core.isSignedIn) return signedOut()
            if (isClosed()) return End(false, text(R.string.fb_wear_no_sos, summary.emergencyNumber()))
        }
        // Otherwise the new call would count as part of an old one, and end with it.
        for (old in message.texts("ended")) if (old != id) sos.end(old, SosEnd.Safe)
        val kind = message.text("kind").let { said -> SosKind.entries.find { it.id == said } } ?: SosKind.Sos
        return yesIf(sos.start(id, kind, message.time("at")?.let(clock::fromWatch)))
    }

    /** Whether nobody would hear of an SOS. Somebody may just have paid on another phone, so the server is asked first. */
    private suspend fun isClosed(): Boolean {
        fun closed() = core.config.value?.alarms == false
        if (closed()) withTimeoutOrNull(CLOSED_MS) { core.fetchConfig() }
        return closed()
    }

    private suspend fun endSos(message: JsonObject): End {
        val reason = message.text("reason").let { said -> SosEnd.entries.find { it.id == said } } ?: SosEnd.Safe
        return yesIf(sos.end(message.text("id") ?: return NO, reason))
    }

    /** "How are you?" to one person. The id makes the same question of a message that comes twice. */
    private suspend fun ask(id: String?, memberId: String?): End {
        if (id == null || memberId == null) return NO
        val body = buildJsonObject {
            put("id", id)
            putJsonArray("memberIds") { add(memberId) }
        }
        // Nobody wants to have asked an hour ago.
        val until = core.now().plus(ASK_LIFE)
        return came(core.queue.enqueue("/device/checkins", body, key = "wear.ask", expiresAt = until, urgent = true).await(ASK))
    }

    /** [harmless] is false when the token may be the "I need help" of a question that is gone here. */
    private suspend fun answer(token: String?, alert: Envelope?, harmless: Boolean, touched: Boolean): End {
        token ?: return NO
        // A sleeve that brushes the glass is enough for "seen". The phone goes on ringing.
        if (token == alert?.data?.text("seenToken")) return came(core.act(token, wait = ANSWER))
        // That somebody is well, or has heard it, only a finger can say. For help nobody has to prove that.
        if (!touched && harmless && !isHelp(token, alert)) return NO
        // The phone stops ringing at once, whatever becomes of the answer. Whoever is on the way still needs the card of an SOS.
        if (alert?.type == "sos.start") core.ports.alert?.stopSound() else alert?.let { core.notifier.cancel(it.tag) }
        if (isHelp(token, alert)) return help(token)
        val end = core.act(token, wait = ANSWER)
        // The watch knows what it was, and at a no it calls for help.
        return if (end == Delivery.Waiting && !harmless) NO else came(end)
    }

    /** Only two things count: the server has it, or an SOS is out. Without our yes the watch starts that SOS itself. */
    private suspend fun help(token: String): End {
        if (core.act(token, wait = HELP, id = HELP_BUTTON) is Delivery.Delivered) return YES
        return yesIf(sos.start(helpSosId(token), SosKind.Sos, at = null))
    }

    private fun isHelp(token: String, alert: Envelope?): Boolean =
        token == core.config.value?.summary?.question?.helpToken || token == alert?.data?.text("helpToken") ||
            alert?.notify?.actions.orEmpty().any { it is Action.Server && it.id == HELP_BUTTON && it.token == token }

    private fun harmless(): Set<String?> = core.config.value?.summary?.run { setOf(question?.okToken, nextDose?.takenToken) }.orEmpty()

    private fun open(link: String?): End {
        link ?: return NO
        return when (opener.open(link)) {
            Opener.Opened.Now -> YES
            Opener.Opened.OnTap -> End(true, text(R.string.fb_wear_on_phone))
            Opener.Opened.No -> NO
        }
    }

    /**
     * What became of something that was sent. Without a message the watch uses its own words. `counted: false` stands
     * beside a sentence that is not good news: it is too early for this medicine, or it has been taken already.
     */
    private fun came(delivery: Delivery): End = when (delivery) {
        is Delivery.Delivered -> End(delivery.json?.bool("counted") != false, delivery.json?.text("message"))
        is Delivery.Refused -> End(false, delivery.message)
        Delivery.Expired -> NO
        Delivery.Waiting -> End(true, text(R.string.fb_wear_waiting))
    }

    private inline fun signedIn(does: () -> End): End = if (core.isSignedIn) does() else signedOut()

    /** The family would take it for more than it is. */
    private inline fun notOff(does: () -> End): End = signedIn { if (core.config.value?.off == true) End(false, text(R.string.fb_wear_off)) else does() }

    private fun signedOut() = End(false, text(R.string.fb_wear_signed_out))

    private fun yesIf(done: Boolean) = if (done) YES else NO

    private fun text(id: Int, vararg with: Any): String = core.localized(context).getString(id, *with)

    private companion object {
        val YES = End(true)
        val NO = End(false)
        const val HELP_BUTTON = "help"
        const val READY_MS = 2_000L
        const val CLOSED_MS = 2_500L

        /** Long enough to hear that the server does not want it, short enough for somebody who looks at their wrist. */
        val ANSWER: Duration = Duration.ofSeconds(3)
        val ASK: Duration = Duration.ofSeconds(5)
        val HELP: Duration = Duration.ofSeconds(6)
        val ASK_LIFE: Duration = Duration.ofMinutes(30)
    }
}
