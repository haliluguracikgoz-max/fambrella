package online.fambrella.alert.sms

import android.content.Context
import android.text.format.DateFormat
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import online.fambrella.alert.R
import online.fambrella.core.LocPoint
import online.fambrella.core.SosEnd
import online.fambrella.core.SosKind

/** The sentences for an SMS in one language, from `res/values*`. The names of the parameters are their placeholders. */
internal data class SmsWords(
    /** `{time}` */
    val sos: String,
    /** `{time}` */
    val silentSos: String,
    /** `{name}` */
    val needsHelp: String,
    /** `{name}`; the phone suspects it, nobody knows. */
    val crash: String,
    val callNow: String,
    val doNotCall: String,
    /** `{link}` */
    val place: String,
    /** `{time}` and `{link}` */
    val oldPlace: String,
    val noPlace: String,
    /** `{note}` */
    val note: String,
    /** `{name}` and `{time}` */
    val safe: String,
    /** `{name}` */
    val mistake: String,
    /** `{name}` and `{time}`; it ended, but not by the person. */
    val unconfirmed: String,
    /** `HH:mm`, or `h:mm a` where the phone is set to twelve hours. */
    val clock: DateTimeFormatter,
) {
    companion object {
        /** In the language of [context]. */
        fun of(context: Context): SmsWords = with(context.resources) {
            SmsWords(
                sos = getString(R.string.fb_sms_sos),
                silentSos = getString(R.string.fb_sms_silent),
                needsHelp = getString(R.string.fb_sms_help),
                crash = getString(R.string.fb_sms_crash),
                callNow = getString(R.string.fb_sms_call),
                doNotCall = getString(R.string.fb_sms_no_call),
                place = getString(R.string.fb_sms_place),
                oldPlace = getString(R.string.fb_sms_old_place),
                noPlace = getString(R.string.fb_sms_no_place),
                note = getString(R.string.fb_sms_note),
                safe = getString(R.string.fb_sms_safe),
                mistake = getString(R.string.fb_sms_mistake),
                unconfirmed = getString(R.string.fb_sms_unconfirmed),
                clock = DateTimeFormatter.ofPattern(if (DateFormat.is24HourFormat(context)) "HH:mm" else "h:mm a", configuration.locales[0]),
            )
        }
    }
}

/**
 * The SMS of an SOS. Whoever gets it may not have the app, may be asleep and may read only the preview: the first line
 * says what it is, the second who and what to do, then comes where.
 */
internal class SmsText(private val words: SmsWords, private val zone: ZoneId) {
    /** Somebody needs help. */
    fun alarm(kind: SosKind, name: String, askedAt: Instant, point: LocPoint?, note: String?, now: Instant): String {
        val head = (if (kind == SosKind.Silent) words.silentSos else words.sos).fill("time" to clock(askedAt))
        val who = (if (kind == SosKind.Crash) words.crash else words.needsHelp).fill("name" to short(name))
        val todo = if (kind == SosKind.Silent) words.doNotCall else words.callNow
        val where = when {
            point == null -> words.noPlace
            Duration.between(point.at, now) > OLD -> words.oldPlace.fill("time" to clock(point.at), "link" to link(point))
            else -> words.place.fill("link" to link(point))
        }
        val message = plain("$head\n$who $todo\n$where")
        val remark = note?.trim()?.takeIf(String::isNotEmpty)?.let { words.note.fill("note" to it.replace('\n', ' ')) }
        return if (remark == null) signed(message) else withNote(message, remark)
    }

    /** It is over. Goes to those who got the first message. Only the person can say that all is well. */
    fun over(end: SosEnd, confirmed: Boolean, name: String, at: Instant): String {
        val sentence = if (!confirmed) words.unconfirmed else if (end == SosEnd.Mistake) words.mistake else words.safe
        return signed(plain(sentence.fill("name" to short(name), "time" to clock(at))))
    }

    /** What the person wrote may cost one more part, not more; the end of a long one is left out. */
    private fun withNote(message: String, remark: String): String {
        val most = Gsm7.split(signed(message)).size + 1
        var note = remark
        while (note.length > 1) {
            val whole = signed(plain("$message\n$note"))
            if (Gsm7.split(whole).size <= most) return whole
            note = note.dropLast(if (note.endsWith("…")) 9 else 8).trimEnd() + "…"
        }
        return signed(message)
    }

    /** The name of the app goes last, and only where it costs nothing. */
    private fun signed(message: String): String {
        val whole = "$message\n$SENDER"
        return if (Gsm7.split(whole).size > Gsm7.split(message).size) message else whole
    }

    /** Either the whole message in the letters of SMS, or all of it as it is: mixing gains nothing. */
    private fun plain(message: String): String = Gsm7.plain(message) ?: message

    private fun clock(at: Instant): String = words.clock.format(at.atZone(zone))

    private fun short(name: String): String {
        val clean = name.trim().replace('\n', ' ')
        return if (clean.length <= NAME) clean else clean.take(NAME - 1).trimEnd() + "…"
    }

    private fun String.fill(vararg parts: Pair<String, String>): String =
        PLACEHOLDER.replace(this) { found -> parts.firstOrNull { it.first == found.groupValues[1] }?.second ?: found.value }

    companion object {
        private const val SENDER = "Fambrella"
        private const val NAME = 24
        private val PLACEHOLDER = Regex("\\{(\\w+)\\}")

        /** From this age on a position is called the last known one, with its time. */
        val OLD: Duration = Duration.ofMinutes(3)

        /** Opens in the map app or the browser of any phone. Five decimals are one metre. */
        fun link(point: LocPoint): String = "https://maps.google.com/?q=%.5f,%.5f".format(Locale.ROOT, point.lat, point.lng)
    }
}
