package online.fambrella.alert.health

import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import androidx.core.app.NotificationCompat
import java.time.LocalDate
import java.util.Locale
import online.fambrella.alert.BuildConfig
import online.fambrella.alert.R
import online.fambrella.alert.emergency.Dialler
import online.fambrella.core.DeviceConfig
import online.fambrella.core.FbChannel
import online.fambrella.core.FbCoreApi

/** The card for whoever finds this phone: what stands on it, in which language, and the quiet notification that opens it. */
internal class Health(private val app: Context, private val core: FbCoreApi, private val dialler: Dialler) {
    /** What the notification was made from. */
    private var shown: Any? = null

    /** Words in the language of the country the phone is in: they are for whoever helps, not for the owner. */
    fun texts(context: Context): Context {
        val locale = Locale.forLanguageTag(HelperLanguage.of(dialler.country()).let { if (it == "ar") "ar-u-nu-latn" else it })
        val config = Configuration(context.resources.configuration)
        config.setLocale(locale)
        config.setLayoutDirection(locale)
        return context.createConfigurationContext(config)
    }

    fun title(texts: Context): String = texts.getString(if (BuildConfig.HEALTH) R.string.fb_alert_health_title else R.string.fb_alert_health_plain)

    /** Null when the person does not want it on the lock screen, or there is nothing on it. */
    fun page(config: DeviceConfig?): HealthPage? = config?.healthCard?.let { HealthPage.of(it, dialler.emergencyNumber(), LocalDate.now()) }

    /** The photo of the person. Null when there is none: the core would then draw a letter. */
    suspend fun photo(sizePx: Int): Bitmap? {
        val summary = core.config.value?.summary ?: return null
        val face = summary.members.firstOrNull { it.memberId == summary.meId }?.face?.takeIf { it.photoUrl != null } ?: return null
        val letter = core.faces.cached(face.copy(photoUrl = null), sizePx)
        return core.faces.load(face, sizePx).takeUnless(letter::sameAs)
    }

    /**
     * Puts up the notification, or takes it away. Whoever wipes it off an unlocked phone gets it back with the next
     * settings from the server; for good it goes only with the switch in the app.
     */
    fun follow(config: DeviceConfig?) {
        val texts = texts(app)
        val now = config?.takeIf { page(it) != null }?.let { it.version to title(texts) }
        if (now == shown && now != null) return
        if (now != null || shown != Unit) put(texts.takeIf { now != null })
        shown = now ?: Unit
    }

    private fun put(texts: Context?) {
        if (texts == null) return core.notifier.cancel(TAG)
        val builder = core.notifier.builder(FbChannel.Health)
            .setContentTitle(title(texts))
            .setContentText(texts.getString(R.string.fb_alert_health_hint))
            .setContentIntent(HealthActivity.pending(app))
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setSortKey("z")
            .setOngoing(true)
            .setAutoCancel(false)
            .setSilent(true)
            .setShowWhen(false)
            .setLocalOnly(true)
        core.notifier.post(TAG, builder.build())
    }

    private companion object {
        const val TAG = "health"
    }
}

/** What people speak where the phone is, as far as this app speaks it; otherwise English. */
internal object HelperLanguage {
    private val countries = listOf(
        "tr" to "TR",
        "de" to "AT CH DE LI",
        "fr" to "BE BF BI BJ BL CD CF CG CI CM DJ FR GA GF GN GP HT KM LU MC MF MG ML MQ NC NE PF PM RE SN TD TG WF YT",
        "es" to "AR BO CL CO CR CU DO EC ES GQ GT HN MX NI PA PE PR PY SV UY VE",
        "pt" to "AO BR CV GW MZ PT ST TL",
        "ar" to "AE BH DZ EG EH IQ JO KW LB LY MA MR OM PS QA SA SD SY TN YE",
    ).flatMap { (lang, codes) -> codes.split(' ').map { it to lang } }.toMap()

    fun of(country: String?): String = countries[country] ?: "en"
}
