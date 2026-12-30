package online.fambrella.alert.sms

import android.Manifest.permission.SEND_SMS
import android.app.Activity
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.telephony.SmsManager
import android.telephony.SmsMessage
import android.telephony.SubscriptionManager
import android.telephony.TelephonyManager
import java.util.concurrent.ConcurrentHashMap
import online.fambrella.alert.AlertReceiver
import online.fambrella.alert.BuildConfig
import online.fambrella.alert.sos.SosRecord.Sms
import online.fambrella.alert.sos.SosRecord.Sms.State

/**
 * The only place that sends SMS, and only for an SOS. In a build without the permission, or when the person has not
 * given it, [direct] is false: then the finished message opens in the SMS app, see [compose].
 */
internal class SmsSender(private val context: Context) {
    /** One attempt to send one message, whose parts are reported one by one. */
    private class Attempt {
        val sent = mutableSetOf<Int>()
        var failed = false
    }

    /** What became of a message of the SOS [id]. */
    class Report(val id: String, val key: String, val state: State)

    private val attempts = ConcurrentHashMap<List<String>, Attempt>()

    /** Whether this phone can send by itself. */
    val direct: Boolean
        get() = BuildConfig.SEND_SMS && context.packageManager.hasSystemFeature(PackageManager.FEATURE_TELEPHONY) &&
            context.checkSelfPermission(SEND_SMS) == PackageManager.PERMISSION_GRANTED

    /** Whether that can work at all. Without a SIM it is only tried, in case the phone is wrong about it. */
    val possible: Boolean get() = direct && hasSim()

    private fun hasSim(): Boolean {
        val phone = context.getSystemService(TelephonyManager::class.java)
        val slots = if (Build.VERSION.SDK_INT >= 30) phone.activeModemCount else @Suppress("DEPRECATION") phone.phoneCount
        return (0 until slots).any { phone.getSimState(it) != TelephonyManager.SIM_STATE_ABSENT }
    }

    /** Hands a message to the phone network and returns the number of its parts. */
    fun send(id: String, sms: Sms, text: String): Int {
        val manager = manager(sms.tries)
        val parts = manager.divideMessage(text)
        val name = listOf(id, sms.key, sms.tries.toString())
        fun reports(action: String) = ArrayList(parts.indices.map { report(action, name + listOf("$it", "${parts.size}")) })
        attempts[name] = Attempt()
        manager.sendMultipartTextMessage(Phones.dialable(sms.phone), null, parts, reports(AlertReceiver.SMS_SENT), reports(AlertReceiver.SMS_DELIVERED))
        return parts.size
    }

    /** The phone network has taken a part, or not. A message is sent when all its parts are. */
    fun onSent(part: Uri, result: Int): Report? {
        val name = part.pathSegments
        val index = name[3].toInt()
        val parts = name[4].toInt()
        // Null after a restart of the process. Then nobody has counted, and the last part has to be enough.
        val attempt = attempts[name.take(3)]
        if (attempt?.failed == true) return null
        if (result != Activity.RESULT_OK) {
            attempt?.failed = true
            return Report(name[0], name[1], if (result in HOPELESS) State.Failed else State.Waiting)
        }
        attempt?.sent?.add(index)
        val all = if (attempt == null) index == parts - 1 else attempt.sent.size == parts
        return if (all) Report(name[0], name[1], State.Sent) else null
    }

    /** The other phone has confirmed a part, or the network gives up on it. */
    fun onDelivered(part: Uri, report: Intent): Report? {
        val pdu = report.getByteArrayExtra("pdu") ?: return null
        val status = SmsMessage.createFromPdu(pdu, report.getStringExtra("format"))?.status
        return if (status == 0) Report(part.pathSegments[0], part.pathSegments[1], State.Delivered) else null
    }

    /**
     * The finished message in the SMS app, where the person only has to press "send". For one person at a time: the
     * same message to several becomes an MMS there, and that needs internet.
     */
    fun compose(phone: String, text: String): Intent =
        Intent(Intent.ACTION_SENDTO, Uri.fromParts("smsto", Phones.dialable(phone), null)).putExtra("sms_body", text)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

    /**
     * Always one SIM by name: with two of them and no default Android would ask on the screen. The first choice is the
     * one the person has chosen for messages; every further try takes the next one, which may have a signal or credit.
     */
    private fun manager(tries: Int): SmsManager {
        val slots = if (Build.VERSION.SDK_INT >= 34) (0..3).map(SubscriptionManager::getSubscriptionId) else
            context.getSystemService(SubscriptionManager::class.java).let { sims ->
                if (Build.VERSION.SDK_INT >= 29) (0..3).mapNotNull { sims?.getSubscriptionIds(it)?.firstOrNull() } else emptyList()
            }
        val chosen = listOf(
            SubscriptionManager.getDefaultSmsSubscriptionId(),
            SubscriptionManager.getDefaultVoiceSubscriptionId(),
            SubscriptionManager.getDefaultDataSubscriptionId(),
        )
        val sims = (chosen + slots).filter { it != SubscriptionManager.INVALID_SUBSCRIPTION_ID && it != SubscriptionManager.DEFAULT_SUBSCRIPTION_ID }.distinct()
        val sim = if (sims.isEmpty()) SubscriptionManager.getDefaultSmsSubscriptionId() else sims[tries % sims.size]
        return if (Build.VERSION.SDK_INT >= 31) context.getSystemService(SmsManager::class.java).createForSubscriptionId(sim)
        else @Suppress("DEPRECATION") SmsManager.getSmsManagerForSubscriptionId(sim)
    }

    /** Android writes the report of the other phone into the intent, so that one has to be mutable. */
    private fun report(action: String, name: List<String>): PendingIntent {
        val uri = Uri.Builder().scheme("fb").authority("sms").apply { name.forEach(::appendPath) }.build()
        val mutable = if (action == AlertReceiver.SMS_DELIVERED && Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else PendingIntent.FLAG_IMMUTABLE
        return PendingIntent.getBroadcast(context, 0, AlertReceiver.intent(context, action).setData(uri), PendingIntent.FLAG_UPDATE_CURRENT or mutable)
    }

    private companion object {
        /** A number for paid services that Android or the person does not let us write to. */
        val HOPELESS = setOf(SmsManager.RESULT_ERROR_SHORT_CODE_NOT_ALLOWED, SmsManager.RESULT_ERROR_SHORT_CODE_NEVER_ALLOWED)
    }
}
