package online.fambrella.wear.watchface

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.res.Resources
import android.graphics.drawable.Icon
import androidx.wear.watchface.complications.data.ComplicationData
import androidx.wear.watchface.complications.data.ComplicationText
import androidx.wear.watchface.complications.data.ComplicationType
import androidx.wear.watchface.complications.data.LongTextComplicationData
import androidx.wear.watchface.complications.data.MonochromaticImage
import androidx.wear.watchface.complications.data.PlainComplicationText
import androidx.wear.watchface.complications.data.RangedValueComplicationData
import androidx.wear.watchface.complications.data.ShortTextComplicationData
import androidx.wear.watchface.complications.datasource.ComplicationRequest
import androidx.wear.watchface.complications.datasource.SuspendingComplicationDataSourceService
import online.fambrella.watchlink.MemberState
import online.fambrella.wear.R
import online.fambrella.wear.app
import online.fambrella.wear.core.AlertKind
import online.fambrella.wear.core.Phone
import online.fambrella.wear.core.WatchState
import online.fambrella.wear.core.familyStatus
import online.fambrella.wear.core.shortName
import online.fambrella.wear.core.updatedAt
import online.fambrella.wear.text.headline
import online.fambrella.wear.text.inLanguage
import online.fambrella.wear.ui.MainActivity

/** How the family is doing, on the watch face: how many are fine, or who needs attention. */
class FamilyComplication : SuspendingComplicationDataSourceService() {

    override suspend fun onComplicationRequest(request: ComplicationRequest): ComplicationData? {
        val state = app.core.state.value
        return complication(this, request.complicationType, glance(state, System.currentTimeMillis(), inLanguage(state.summary?.lang).resources), tap(this))
    }

    override fun getPreviewData(type: ComplicationType): ComplicationData? =
        complication(
            this,
            type,
            Glance("4/4", resources.getString(R.string.everyone_fine), resources.getQuantityString(R.plurals.spoken_fine, 4, 4, 4), 4, 4),
            null,
        )

    private fun tap(context: Context): PendingIntent =
        PendingIntent.getActivity(
            context, 0, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
}

internal fun complication(context: Context, type: ComplicationType, glance: Glance, tap: PendingIntent?): ComplicationData? {
    fun plain(text: String): ComplicationText = PlainComplicationText.Builder(text).build()
    val icon = MonochromaticImage.Builder(Icon.createWithResource(context, R.drawable.ic_stat_fambrella)).build()
    val short = plain(glance.short)
    val spoken = plain(glance.spoken)
    return when (type) {
        ComplicationType.SHORT_TEXT ->
            ShortTextComplicationData.Builder(short, spoken).setMonochromaticImage(icon).setTapAction(tap).build()
        ComplicationType.LONG_TEXT ->
            LongTextComplicationData.Builder(plain(glance.long), spoken).setMonochromaticImage(icon).setTapAction(tap).build()
        ComplicationType.RANGED_VALUE ->
            // The scale must not be empty, not even while nothing is known.
            RangedValueComplicationData.Builder(glance.fine.toFloat(), 0f, glance.known.coerceAtLeast(1).toFloat(), spoken)
                .setText(short).setMonochromaticImage(icon).setTapAction(tap).build()
        else -> null
    }
}

/** [short] has room for seven characters: a count, or the name of whoever needs attention. */
internal data class Glance(val short: String, val long: String, val spoken: String, val fine: Int, val known: Int)

internal fun glance(state: WatchState, now: Long, words: Resources): Glance {
    val family = state.family ?: return unknown(words.getString(R.string.app_name), words.getString(R.string.spoken_open_app))
    val status = family.familyStatus()
    val worst = status.attention.firstOrNull()
    val concern = state.concern?.takeUnless { worst?.state == MemberState.SOS }
    // An alert that names nobody still says that not all is well.
    if (concern != null || worst != null) {
        val name = if (concern != null) concern.name else worst?.name
        val headline = words.headline(state)
        // Everybody around can read a watch face. That somebody hides is not for them.
        val hides = (if (concern != null) concern.memberId else worst?.memberId) in state.hiding
        return Glance(
            short = name?.let { shorten(family.shortName(it)) } ?: "!",
            long = when {
                hides -> name.orEmpty()
                headline.length <= LONG -> headline
                concern?.kind == AlertKind.HELP -> name ?: headline
                else -> words.headline(state, family::shortName)
            },
            spoken = if (hides) name.orEmpty() else headline,
            fine = status.fine,
            known = status.known,
        )
    }
    // "4/4" is a promise. Nobody can make it for a phone that is out of reach, or that has said nothing for hours.
    return when {
        state.phone == Phone.AWAY -> unknown(words.getString(R.string.phone_away))
        state.phone == Phone.NO_APP -> unknown(words.getString(R.string.no_app_title))
        status.known == 0 || now - (state.updatedAt ?: 0) > TRUSTED ->
            unknown(words.getString(R.string.app_name), words.getString(R.string.spoken_open_app))
        else -> Glance(
            "${status.fine}/${status.known}", words.headline(state),
            words.getQuantityString(R.plurals.spoken_fine, status.fine, status.fine, status.known), status.fine, status.known,
        )
    }
}

private fun unknown(text: String, spoken: String = text) = Glance("–", text, spoken, 0, 0)

/** For so long the last news counts on a watch face, where there is no room to say how old it is. */
private const val TRUSTED = 3 * 60 * 60_000L

/** Watch faces cut hard after seven characters. A point says that there is more. */
private fun shorten(name: String): String = if (name.length <= 7) name else name.take(6).trimEnd() + "."

/** About as much as a watch face shows on its two lines, with the two marks around the name. */
private const val LONG = 22
