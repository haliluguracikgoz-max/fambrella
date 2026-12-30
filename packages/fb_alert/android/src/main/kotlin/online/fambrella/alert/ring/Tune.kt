package online.fambrella.alert.ring

import androidx.annotation.RawRes
import java.nio.ByteBuffer
import java.nio.ByteOrder
import online.fambrella.alert.R
import online.fambrella.alert.board.Alert

/** What is heard and felt. The sounds come from `brand/sounds`; those that last are cut so that they join without a gap. */
internal enum class Tune(
    @param:RawRes val sound: Int,
    /** Silence before it starts again. */
    val pauseMs: Int,
    /** Vibration: off, on, off, on … */
    val rhythm: LongArray,
    /** Starts quietly, so that somebody who is well has time to say so. */
    val rises: Boolean = false,
    /** Cannot be turned down with the volume keys, because somebody is looking for this phone or its owner. */
    val insists: Boolean = false,
) {
    Siren(R.raw.fb_alert_siren, 0, longArrayOf(0, 700, 300), insists = true),
    Sos(R.raw.fb_alert_sos, 0, longArrayOf(0, 180, 120, 180, 120, 180, 700)),
    Urgent(R.raw.fb_alert_urgent, 1000, longArrayOf(0, 400, 200, 400, 1400)),
    Crash(R.raw.fb_alert_siren, 0, longArrayOf(0, 500, 500), rises = true, insists = true);

    companion object {
        fun of(kind: Alert.Kind): Tune = when (kind) {
            Alert.Kind.Crash -> Crash
            Alert.Kind.Sos, Alert.Kind.Timer, Alert.Kind.Help -> Sos
            Alert.Kind.Siren -> Siren
            Alert.Kind.Due, Alert.Kind.Question -> Urgent
        }

        /** How loud a rising tune is after [ms], as a share of full volume. */
        fun rise(ms: Long): Float = (0.25f + 0.75f * ms / 15_000f).coerceIn(0.25f, 1f)
    }
}

/** 16-bit sound from a WAV file. */
internal class Pcm(val bytes: ByteArray, val rate: Int, val channels: Int) {
    val frames: Int get() = bytes.size / 2 / channels

    /** With silence at the end. */
    fun padded(ms: Int): Pcm = if (ms == 0) this else Pcm(bytes.copyOf(bytes.size + rate * ms / 1000 * 2 * channels), rate, channels)

    companion object {
        /** Reads the parts of the file by their names, so that further ones do no harm. */
        fun parse(file: ByteArray): Pcm {
            val data = ByteBuffer.wrap(file).order(ByteOrder.LITTLE_ENDIAN)
            var rate = 44_100
            var channels = 1
            var at = 12
            while (at + 8 <= file.size) {
                val name = String(file, at, 4, Charsets.US_ASCII)
                val size = data.getInt(at + 4)
                if (name == "fmt ") {
                    channels = data.getShort(at + 10).toInt()
                    rate = data.getInt(at + 12)
                }
                if (name == "data") return Pcm(file.copyOfRange(at + 8, minOf(at + 8 + size, file.size)), rate, channels)
                at += 8 + size + size % 2
            }
            throw IllegalArgumentException("no sound in it")
        }
    }
}
