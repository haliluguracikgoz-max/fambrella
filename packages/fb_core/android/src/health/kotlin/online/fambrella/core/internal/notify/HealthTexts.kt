package online.fambrella.core.internal.notify

import online.fambrella.core.R

/** The names of the channels that a build with `FB_HEALTH=false` leaves out; there `src/nohealth` stands in. */
internal object HealthTexts {
    val meds = R.string.fb_core_channel_meds
    val medsText = R.string.fb_core_channel_meds_text
    val mood = R.string.fb_core_channel_mood
    val moodText = R.string.fb_core_channel_mood_text
    val card = R.string.fb_core_channel_health
    val cardText = R.string.fb_core_channel_health_text
}
