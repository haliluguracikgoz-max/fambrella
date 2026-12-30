package online.fambrella.location

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.hardware.TriggerEvent
import android.hardware.TriggerEventListener
import android.os.PowerManager
import kotlin.coroutines.resume
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull

/**
 * The sensor that wakes the phone when somebody walks or drives with it. It is a small chip of its own that needs hardly
 * any power and no permission, and it says only "now": no steps, no direction, nothing about what somebody does.
 */
internal class MotionSensor(context: Context) {
    private val sensors = context.getSystemService(SensorManager::class.java)
    private val power = context.getSystemService(PowerManager::class.java)
    private val sensor: Sensor? = sensors.getDefaultSensor(Sensor.TYPE_SIGNIFICANT_MOTION)

    /** False on phones that do not have it. */
    val exists: Boolean get() = sensor != null

    /** Calls [onMotion] once, when the phone is moved the next time, or never. The result takes that back. */
    fun arm(onMotion: () -> Unit): () -> Unit {
        val sensor = sensor ?: return {}
        val listener = object : TriggerEventListener() {
            override fun onTrigger(event: TriggerEvent) = onMotion()
        }
        sensors.requestTriggerSensor(listener, sensor)
        return { sensors.cancelTriggerSensor(listener, sensor) }
    }

    /** Waits until the phone is moved, for ever on phones without the sensor. */
    suspend fun motion(): Unit = suspendCancellableCoroutine { waiting ->
        val disarm = arm { waiting.resume(Unit) }
        waiting.invokeOnCancellation { disarm() }
    }
    /**
     * Whether somebody walks with the phone at this moment, see [Gait]. It holds the processor awake for the seconds it
     * takes, so this is only for right after the phone was moved. The readings are forgotten at once.
     */
    suspend fun feelsSteps(): Boolean {
        val sensor = sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER) ?: return false
        val gait = Gait()
        var listener: SensorEventListener? = null
        val lock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "fambrella:steps")
        lock.acquire(Gait.LISTENS_MS + 500)
        try {
            return withTimeoutOrNull(Gait.LISTENS_MS) {
                suspendCancellableCoroutine { waiting ->
                    listener = object : SensorEventListener {
                        override fun onSensorChanged(event: SensorEvent) {
                            val (x, y, z) = event.values
                            if (gait.onSample(event.timestamp, x, y, z) && waiting.isActive) waiting.resume(true)
                        }

                        override fun onAccuracyChanged(sensor: Sensor, accuracy: Int) = Unit
                    }
                    sensors.registerListener(listener, sensor, SAMPLE_US, BATCH_US)
                }
            } ?: false
        } finally {
            listener?.let(sensors::unregisterListener)
            if (lock.isHeld) lock.release()
        }
    }

    private companion object {
        /** Fast enough that the trembling of an engine does not look like something slower. */
        const val SAMPLE_US = 5_000
        const val BATCH_US = 400_000
    }
}
