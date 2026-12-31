package online.fambrella.wear.platform

import android.content.Context
import android.media.AudioAttributes
import android.os.Build
import android.os.PowerManager
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import online.fambrella.wear.core.AlertKind
import online.fambrella.wear.core.Feel

/** Everything the wrist can feel. */
class Buzzer(context: Context, private val scope: CoroutineScope) {
    private val vibrator: Vibrator =
        if (Build.VERSION.SDK_INT >= 31) {
            context.getSystemService(VibratorManager::class.java).defaultVibrator
        } else {
            context.getSystemService(Vibrator::class.java)
        }
    private val awake = context.getSystemService(PowerManager::class.java)
        .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "fambrella:ring").apply { setReferenceCounted(false) }
    private var ringing: Job? = null

    fun feel(feel: Feel) = play(
        when (feel) {
            Feel.DONE -> pulses(60 at 160)
            Feel.FAILED -> pulses(90 at 220, 90 at 220)
            Feel.SOS_STARTED -> pulses(400 at 255)
            Feel.GOOD_NEWS -> pulses(60 at 120, 140 at 200)
        },
    )

    /** While the SOS button is held: each step is stronger than the one before. */
    fun step(step: Int) = play(pulses(30 + 20 * step at 90 + 50 * step))

    /**
     * Shakes the wrist for as long as [who] names an alert, each kind in its own rhythm, or until [stop]. Round by round,
     * because one long pattern does not last: the system's own shake for the notification takes its place, and older watches
     * end it as soon as the screen goes dark.
     */
    fun ring(who: () -> AlertKind?) {
        ringing?.cancel()
        ringing = scope.launch {
            while (true) {
                val rhythm = who()?.let(::rhythm)?.ifEmpty { null } ?: break
                val round = rhythm.sumOf { it.ms + GAP } + REST
                // A sleeping watch would not wake for the next round.
                awake.acquire(round + 500)
                play(pulses(*rhythm.toTypedArray()))
                delay(round)
            }
        }
    }

    fun stop() {
        ringing?.cancel()
        ringing = null
        vibrator.cancel()
        if (awake.isHeld) awake.release()
    }

    private fun rhythm(kind: AlertKind): List<Pulse> = when (kind) {
        AlertKind.SIREN -> listOf(600 at 255, 600 at 255, 600 at 255)
        // short short short, long long long, short short short
        AlertKind.SOS, AlertKind.HELP -> List(3) { 150 at 255 } + List(3) { 450 at 255 } + List(3) { 150 at 255 }
        AlertKind.TIMER -> listOf(350 at 255, 350 at 255)
        AlertKind.CHECKIN_LOUD -> listOf(220 at 255, 220 at 255, 220 at 255)
        AlertKind.CHECKIN -> listOf(160 at 220, 160 at 220)
        AlertKind.SOS_CLOSED, AlertKind.SOS_OVER -> emptyList()
    }

    private class Pulse(val ms: Int, val strength: Int)

    private infix fun Int.at(strength: Int) = Pulse(this, strength.coerceAtMost(255))

    private fun pulses(vararg pulses: Pulse): VibrationEffect {
        val timings = mutableListOf<Long>()
        val strengths = mutableListOf<Int>()
        pulses.forEachIndexed { i, pulse ->
            timings += if (i > 0) GAP else 0L
            strengths += 0
            timings += pulse.ms.toLong()
            strengths += pulse.strength
        }
        return VibrationEffect.createWaveform(timings.toLongArray(), strengths.toIntArray(), -1)
    }

    /** As an alarm: it must also be felt in "do not disturb" and while another app is on the screen. */
    private fun play(effect: VibrationEffect) {
        if (Build.VERSION.SDK_INT >= 33) {
            vibrator.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
        } else {
            @Suppress("DEPRECATION")
            vibrator.vibrate(effect, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
        }
    }

    private companion object {
        const val GAP = 150L
        const val REST = 800L
    }
}
