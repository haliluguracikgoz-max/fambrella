package online.fambrella.location.crash

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.HandlerThread
import android.os.PowerManager
import android.os.SystemClock
import online.fambrella.location.Fix

/**
 * Watches for a crash while somebody drives: hands the readings of the accelerometer and the positions to a
 * [CrashDetector] and calls [onCrash] when that is sure. Needs a running foreground service, or Android delivers
 * nothing in the background.
 *
 * **What keeps the processor awake.** Nothing of our own while somebody just drives: Google counts every wake lock an
 * app holds for a sensor, and two hours of driving would already be too much. It is not needed either. A position comes
 * every second and wakes the processor, and the readings in between wait in the memory of the sensor and come along. If
 * the phone has an accelerometer that can wake the processor by itself, that one is taken, and it goes on when there
 * are no satellites. On a phone that has neither such a sensor nor enough memory, readings are lost whenever the
 * processor sleeps between two positions, and with them perhaps a crash. [note] tells at the start which kind it is.
 *
 * Only after a hard impact a wake lock is held, until it is judged: the satellites may be gone then, and nothing else
 * would wake the phone during the minute that decides. That takes about 25 seconds after a crash and rarely happens
 * without one. The lock ends by itself [LONGEST_MS] after the last hit; hits within 15 seconds are one accident.
 *
 * The readings never leave this object. [note] gets a few words for the diary, never a reading or a position.
 *
 * Every function can be called from any thread, and twice. [onCrash] and the notes come on a thread of this object.
 */
internal class CrashWatch(
    context: Context,
    private val onCrash: () -> Unit,
    private val note: (String) -> Unit,
) {
    private val sensors = context.getSystemService(SensorManager::class.java)
    private val power = context.getSystemService(PowerManager::class.java)
    private val sensor by lazy { findSensor() }
    private var watch: Watch? = null

    /** Begins, or begins again with another [sensitivity]. Does nothing on a phone that cannot do it. */
    @Synchronized
    fun start(sensitivity: Sensitivity) {
        if (watch?.sensitivity == sensitivity) return
        stop()
        watch = Watch(sensor ?: return, sensitivity).takeIf { it.begin() }
    }

    /** Every position there is. While somebody drives, one per second with its speed. */
    @Synchronized
    fun onFix(fix: Fix) {
        watch?.onFix(fix)
    }

    /**
     * Ends at once and forgets everything, also an impact that is being judged. So when a ride seems to be over, wait
     * until the car has stood for two minutes: after a crash it stands, too.
     */
    @Synchronized
    fun stop() {
        watch?.end()
        watch = null
    }

    private fun findSensor(): Sensor? {
        val found = sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER, true)
            ?: sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
        val isGood = found != null && CrashDetector.canJudge(found.maximumRange)
        if (!isGood) note(if (found == null) "crash: no accelerometer" else "crash: accelerometer too weak")
        return found?.takeIf { isGood }
    }

    private inner class Watch(private val sensor: Sensor, val sensitivity: Sensitivity) : SensorEventListener {
        private val thread = HandlerThread("fb-crash").apply { start() }
        private val handler = Handler(thread.looper)
        private val detector = CrashDetector(sensitivity, sensor.maximumRange)
        private val clock = SensorClock()
        private val lock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "fambrella:crash")
            .apply { setReferenceCounted(false) }

        @Volatile
        private var isOver = false

        fun begin(): Boolean {
            val isOn = sensors.registerListener(this, sensor, SAMPLE_US, BATCH_US, handler)
            if (isOn) {
                val range = (sensor.maximumRange / ImpactMeter.G).toInt()
                val wakes = if (sensor.isWakeUpSensor) "wakes the phone" else "does not wake the phone"
                note("crash: on, $sensitivity, up to $range g, holds ${sensor.fifoMaxEventCount} readings, $wakes")
            } else {
                note("crash: accelerometer does not start")
                end()
            }
            return isOn
        }

        fun onFix(fix: Fix) {
            handler.post { act(detector.onFix(fix)) }
        }

        fun end() {
            isOver = true
            sensors.unregisterListener(this)
            handler.post { release() }
            thread.quitSafely()
        }

        override fun onSensorChanged(event: SensorEvent) {
            val at = clock.inOurs(event.timestamp, SystemClock.elapsedRealtimeNanos())
            act(detector.onSample(at, event.values[0], event.values[1], event.values[2]))
        }

        override fun onAccuracyChanged(sensor: Sensor, accuracy: Int) = Unit

        private fun act(what: List<CrashDetector.Do>) {
            if (isOver) return
            for (step in what) {
                when (step) {
                    is CrashDetector.Do.StayAwake ->
                        stayAwake(step.until + BATCH_US / 1000 - SystemClock.elapsedRealtime())
                    is CrashDetector.Do.Dismiss -> {
                        note("crash: impact, but ${step.why.code}")
                        release()
                    }
                    is CrashDetector.Do.Crash -> {
                        note("crash: detected")
                        // The countdown has to get going before the phone may sleep again.
                        stayAwake(HAND_OVER_MS)
                        onCrash()
                    }
                }
            }
        }

        private fun stayAwake(ms: Long) {
            if (ms > 0) lock.acquire(minOf(ms, LONGEST_MS))
        }

        private fun release() {
            if (lock.isHeld) lock.release()
        }
    }

    private companion object {
        /** 100 readings per second. An impact takes about a tenth of a second, and above 200 a permission is needed. */
        const val SAMPLE_US = 10_000

        /** How long readings may wait so that the processor can sleep. The detector copes with five seconds. */
        const val BATCH_US = 2_000_000

        /** A hit is judged after 68 seconds at the latest: 60 to look at, and the rest for what arrives late. */
        const val LONGEST_MS = 70_000L
        const val HAND_OVER_MS = 5_000L
    }
}
