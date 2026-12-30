package online.fambrella.location

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorManager
import android.hardware.TriggerEvent
import android.hardware.TriggerEventListener
import kotlin.coroutines.resume
import kotlinx.coroutines.suspendCancellableCoroutine

/**
 * The sensor that wakes the phone when somebody walks or drives with it. It is a small chip of its own that needs hardly
 * any power and no permission, and it says only "now": no steps, no direction, nothing about what somebody does.
 */
internal class MotionSensor(context: Context) {
    private val sensors = context.getSystemService(SensorManager::class.java)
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
}
