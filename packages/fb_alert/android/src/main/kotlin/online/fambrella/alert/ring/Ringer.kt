package online.fambrella.alert.ring

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.os.Build
import android.os.PowerManager
import android.os.SystemClock
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.util.Log
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull

/**
 * The one voice of this plugin: alarm sound at full volume out of the loudspeaker, and vibration. Everything is put
 * back when it stops: volume, music, vibration, wake lock.
 */
internal class Ringer(
    private val context: Context,
    private val keeper: Keeper,
    scope: CoroutineScope,
    /** Waits until the foreground service runs. Without it Android 17 lets us play, but nobody hears it. */
    private val ready: suspend () -> Unit,
    /** Total silence, or a Do Not Disturb that lets no alarm through. No app can change that. */
    private val muted: () -> Boolean,
    /** The person has turned the volume down. */
    private val turnedDown: () -> Unit,
) {
    private class Wish(val tune: Tune, val id: String, val sinceMs: Long, val askedMs: Long, val untilMs: Long, val yields: Boolean) {
        // Of its own, so that the end of one alert never counts for the next one.
        val heard = MutableStateFlow(Heard.Starting)
    }

    private enum class Heard { Nothing, Starting, Yes, No }

    private val audio = context.getSystemService(AudioManager::class.java)
    private val vibrator = context.getSystemService(Vibrator::class.java)
    private val power = context.getSystemService(PowerManager::class.java)
    private val wish = MutableStateFlow<Wish?>(null)
    @OptIn(ExperimentalCoroutinesApi::class)
    private val heard = wish.flatMapLatest { it?.heard ?: flowOf(Heard.Nothing) }
    private val alarm = attributes(AudioAttributes.USAGE_ALARM)

    /** Quieter, so that the voice of a screen reader can be heard above it. */
    @Volatile var softer = false

    /** The person calls for help themselves: what yields to that is quieter and does not move the phone. */
    val aside = MutableStateFlow(false)

    init {
        scope.launch(Dispatchers.Default.limitedParallelism(1)) {
            // Left over from a process that died while it was ringing.
            if (wish.value == null) keeper.putBack(Volume.ALARM)
            wish.collectLatest { if (it != null) play(it) }
        }
    }

    /** Rings for [lengthMs]. The same [id] again goes on as it is. [yields]: see [aside]. */
    fun ring(tune: Tune, id: String, sinceMs: Long, lengthMs: Long, yields: Boolean = false) {
        val now = wish.value
        if (now?.id == id && now.tune == tune) return
        val askedMs = SystemClock.elapsedRealtime()
        wish.value = Wish(tune, id, sinceMs, askedMs, askedMs + lengthMs, yields)
    }

    fun stop() {
        wish.value = null
    }

    /**
     * Goes through what a siren needs, without a sound. What a process does for the first time takes half a second on a
     * busy phone, and the first siren is as urgent as every later one.
     */
    fun rehearse() {
        if (wish.value != null) return
        runCatching {
            vibrator.hasVibrator()
            isTalking()
            outputs()
            audio.getStreamVolume(AudioManager.STREAM_ALARM)
            Voice(read(Tune.Siren), alarm, null, 0f).stop()
        }.onFailure { Log.w(TAG, "No rehearsal: ${it.javaClass.simpleName}") }
    }

    /** Waits until the sound can be heard, or it is clear that it cannot. */
    suspend fun isHeard(): Boolean = withTimeoutOrNull(HEARD_MS) { heard.first { it != Heard.Starting } } == Heard.Yes

    /** Waits until the sound can be heard, however long that takes. */
    suspend fun awaitHeard() {
        heard.first { it == Heard.Yes }
    }

    private suspend fun play(wish: Wish) {
        val awake = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "fambrella:alert").apply { setReferenceCounted(false) }
        val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE).setAudioAttributes(alarm).build()
        try {
            coroutineScope {
                // The sound does not wait for these. While Android shows many notifications it can take seconds to give a
                // wake lock; until then the phone is awake by the one the core holds while an alert arrives.
                launch(Dispatchers.Default) {
                    runCatching { awake.acquire(wish.leftMs() + 2000) }
                    runCatching { audio.requestAudioFocus(focus) }
                }
                val shaking = launch(Dispatchers.Default) {
                    aside.map { it && wish.yields }.distinctUntilChanged().collect { runCatching { if (it) vibrator.cancel() else vibrate(wish.tune) } }
                }
                withTimeoutOrNull(SERVICE_MS) { ready() }
                while (wish.leftMs() > 0) {
                    try {
                        sing(wish)
                    } catch (e: CancellationException) {
                        throw e
                    } catch (e: RuntimeException) {
                        // The audio service has just restarted, or there is no loudspeaker. It still vibrates.
                        Log.w(TAG, "No sound: ${e.javaClass.simpleName}")
                        wish.heard.value = Heard.No
                        delay(1000)
                    }
                }
                shaking.cancel()
            }
        } finally {
            runCatching { audio.abandonAudioFocusRequest(focus) }
            runCatching { vibrator.cancel() }
            keeper.putBack(Volume.ALARM)
            if (awake.isHeld) awake.release()
        }
    }

    private suspend fun sing(wish: Wish) {
        val sound = read(wish.tune)
        var voices = emptyList<Voice>()
        var place: Any? = null
        var volume = -1
        try {
            while (wish.leftMs() > 0) {
                val call = isTalking()
                val outputs = if (call) emptyList() else outputs()
                val now = call to outputs.map { it.id }
                if (now != place) {
                    // A call has begun or ended, or a headset came or went.
                    place = now
                    voices.forEach(Voice::stop)
                    voices = voices(sound, call, outputs)
                    voices.forEach(Voice::play)
                    // Nothing may get loud next to an ear.
                    if (call) keeper.putBack(Volume.ALARM)
                    volume = -1
                }
                val share = if (wish.tune.rises) Tune.rise(SystemClock.elapsedRealtime() - wish.sinceMs) else 1f
                voices.forEach { it.volume(if (softer || wish.isAside) share * SOFTER else share) }

                if (!call) {
                    val full = audio.getStreamMaxVolume(AudioManager.STREAM_ALARM)
                    val set = audio.getStreamVolume(AudioManager.STREAM_ALARM)
                    when {
                        set >= full -> Unit
                        volume < 0 || wish.tune.insists -> keeper.turn(Volume.ALARM, full)
                        set < volume -> turnedDown()
                    }
                    volume = audio.getStreamVolume(AudioManager.STREAM_ALARM)
                }

                delay(if (wish.heard.value == Heard.Yes) 500 else 60)
                val before = wish.heard.value
                val state = when {
                    !call && muted() -> Heard.No
                    (call || volume > 0) && voices.any(Voice::moves) -> Heard.Yes
                    else -> before
                }
                wish.heard.value = state
                if (state != before) Log.i(TAG, "${wish.tune}: heard $state after ${SystemClock.elapsedRealtime() - wish.askedMs} ms")
            }
        } finally {
            voices.forEach(Voice::stop)
        }
    }

    private fun read(tune: Tune): Pcm =
        context.resources.openRawResource(tune.sound).use { Pcm.parse(it.readBytes()) }.padded(tune.pauseMs)

    private fun outputs(): List<AudioDeviceInfo> = audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS).toList()

    private fun Wish.leftMs() = untilMs - SystemClock.elapsedRealtime()

    private val Wish.isAside get() = yields && aside.value

    /** Whether somebody holds this phone to an ear. An app that has merely forgotten to end its call does not count. */
    private fun isTalking(): Boolean = when (audio.mode) {
        AudioManager.MODE_IN_CALL -> true
        AudioManager.MODE_IN_COMMUNICATION ->
            audio.activePlaybackConfigurations.any { it.audioAttributes.usage == AudioAttributes.USAGE_VOICE_COMMUNICATION }
        else -> false
    }

    /**
     * The loudspeaker at full volume, and quietly whatever is in the ears. During a call only a quiet tone in the call:
     * a siren next to the ear can do harm.
     */
    private fun voices(sound: Pcm, talking: Boolean, outputs: List<AudioDeviceInfo>): List<Voice> {
        if (talking) return listOf(Voice(sound, attributes(AudioAttributes.USAGE_VOICE_COMMUNICATION_SIGNALLING), null, 0.25f))
        // With nothing connected an alarm comes out of the loudspeaker anyway, and asking for it makes Android begin twice.
        if (outputs.all { it.type in BUILT_IN }) return listOf(Voice(sound, alarm, null, 1f))
        val speaker = outputs.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
        val ears = outputs.firstOrNull { it.type in EARS }
        return listOfNotNull(Voice(sound, alarm, speaker, 1f), ears?.let { Voice(sound, alarm, it, 0.08f) })
    }

    private fun attributes(usage: Int) =
        AudioAttributes.Builder().setUsage(usage).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()

    private fun vibrate(tune: Tune) {
        if (!vibrator.hasVibrator()) return
        val effect = VibrationEffect.createWaveform(tune.rhythm, 0)
        if (Build.VERSION.SDK_INT >= 33) vibrator.vibrate(effect, VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM))
        else @Suppress("DEPRECATION") vibrator.vibrate(effect, alarm)
    }

    /** One sound on one device, over and over. */
    private class Voice(sound: Pcm, attributes: AudioAttributes, device: AudioDeviceInfo?, private val level: Float) {
        private val track = AudioTrack.Builder()
            .setAudioAttributes(attributes)
            .setAudioFormat(
                AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(sound.rate)
                    .setChannelMask(if (sound.channels == 1) AudioFormat.CHANNEL_OUT_MONO else AudioFormat.CHANNEL_OUT_STEREO).build(),
            )
            .setTransferMode(AudioTrack.MODE_STATIC)
            .setBufferSizeInBytes(sound.bytes.size)
            .build()
        private var head = 0

        init {
            track.write(sound.bytes, 0, sound.bytes.size)
            track.setLoopPoints(0, sound.frames, -1)
            device?.let(track::setPreferredDevice)
            track.setVolume(level)
        }

        fun play() = track.play()

        fun volume(share: Float) {
            track.setVolume(level * share)
        }

        /** Whether the phone really plays it. */
        fun moves(): Boolean {
            val now = track.playbackHeadPosition
            val moves = now != head && track.playState == AudioTrack.PLAYSTATE_PLAYING
            head = now
            return moves
        }

        fun stop() {
            runCatching { track.stop() }
            track.release()
        }
    }

    private companion object {
        const val TAG = "FbAlert"

        /** The server wants to know within three seconds. */
        const val HEARD_MS = 2500L
        const val SERVICE_MS = 700L
        const val SOFTER = 0.12f
        val BUILT_IN = setOf(
            AudioDeviceInfo.TYPE_BUILTIN_SPEAKER, AudioDeviceInfo.TYPE_BUILTIN_SPEAKER_SAFE, AudioDeviceInfo.TYPE_BUILTIN_EARPIECE,
            AudioDeviceInfo.TYPE_TELEPHONY,
        )
        val EARS = setOf(
            AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_WIRED_HEADPHONES, AudioDeviceInfo.TYPE_USB_HEADSET,
            AudioDeviceInfo.TYPE_BLUETOOTH_A2DP, AudioDeviceInfo.TYPE_BLE_HEADSET, AudioDeviceInfo.TYPE_HEARING_AID,
        )
    }
}
