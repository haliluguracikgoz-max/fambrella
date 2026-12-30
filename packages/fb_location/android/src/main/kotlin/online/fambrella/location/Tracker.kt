package online.fambrella.location

import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.os.SystemClock
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.launch
import online.fambrella.location.crash.CrashWatch
import online.fambrella.location.crash.Sensitivity

/**
 * Looks for positions for as long as [run] runs: hands everything Android says to a [Movement] and does what that
 * decides. One event after the other, so nothing here needs a lock.
 */
internal class Tracker(private val hub: Hub) {
    private val context = hub.context
    private val movement = Movement()
    private val inbox = Inbox<Movement.(Long) -> List<Movement.Do>>(context, "location")
    private val crash = CrashWatch(context, onCrash = hub::onCrash, note = hub::note)

    private var asked: Ask? = null
    private var stopAsking = {}
    private var refusedAt = 0L
    private var askAgainAt = 0L
    private var disarm: (() -> Unit)? = null
    private var armAt = 0L
    private var crashLevel: Sensitivity? = null
    private var pace = Pace()

    /** Works until it is cancelled. */
    suspend fun run(): Unit = coroutineScope {
        val now = SystemClock.elapsedRealtime()
        try {
            pace = hub.pace.value
            perform(movement.onPace(now, pace) + movement.onStart(now, hub.rest.value))
            launch { hub.pace.collect { next -> inbox.put { now -> pace = next; onPace(now, next) } } }
            launch { hub.pings().collect { inbox.put(Movement::onPing) } }
            launch { wifi().collect { id -> inbox.put { now -> onWifi(now, id) } } }
            launch { for (sign in hub.leftFence) inbox.put(Movement::onLeftFence) }
            while (true) {
                adjust()
                step(inbox.next(movement.wake))
            }
        } finally {
            stopAsking()
            disarm?.invoke()
            crash.stop()
            hub.onStopped()
            inbox.close()
        }
    }

    private fun step(event: (Movement.(Long) -> List<Movement.Do>)?) {
        val now = SystemClock.elapsedRealtime()
        if (event != null) perform(movement.event(now))
        // Timers are late when the processor has slept, so every event is also a look at the clock.
        if (movement.wake.let { it != null && it <= now }) perform(movement.onTime(now))
    }

    private fun perform(steps: List<Movement.Do>) {
        for (step in steps) {
            when (step) {
                is Movement.Do.Keep -> hub.keep(step.fix, step.motion, step.source)
                Movement.Do.Send -> hub.hurry()
                Movement.Do.Carried -> hub.onCarried()
                is Movement.Do.Note -> hub.note(step.text)
            }
        }
        hub.onMoved(movement.rest, movement.isMoving)
    }

    /** Makes Android do what is needed now. */
    private fun adjust() {
        val ask = movement.ask
        if (ask != asked && SystemClock.elapsedRealtime() >= askAgainAt) {
            stopAsking()
            asked = ask
            stopAsking = hub.source.ask(ask, onFix = ::onFix, onRefused = ::onRefused)
        }
        armSensor()
        watchForCrash()
    }

    private fun onFix(fix: Fix) {
        crash.onFix(fix)
        inbox.put { now -> onFix(fix, now) }
    }

    private fun onRefused(why: String) {
        hub.note("no positions: $why")
        inbox.put { now ->
            asked = null
            // Perhaps somebody else can help at once, but not on and on.
            askAgainAt = if (now - refusedAt < REFUSED_PAUSE_MS) now + REFUSED_PAUSE_MS else now
            refusedAt = now
            emptyList()
        }
    }

    /**
     * The sensor fires once. On the way it is not needed, and while we look anyway half a minute of rest saves power.
     * The timer for that may be late, but the next ping is not.
     */
    private fun armSensor() {
        val now = SystemClock.elapsedRealtime()
        if (movement.isMoving || pace.sos) {
            disarm?.invoke()
            disarm = null
        } else if (disarm == null && now >= movement.heedsMotionFrom && (now >= armAt || movement.ask.effort == Effort.Free)) {
            disarm = hub.sensor.arm {
                inbox.put { now ->
                    disarm = null
                    armAt = now + SENSOR_PAUSE_MS
                    onMotion(now)
                }
            }
        }
    }

    private fun watchForCrash() {
        val level = hub.sensitivity.takeIf { pace.crash && !pace.sos && movement.isDriving }
        if (level == crashLevel) return
        crashLevel = level
        if (level == null) return crash.stop()
        crash.start(level)
        // The drive began before we noticed it.
        movement.lately.forEach(crash::onFix)
    }

    /** The Wi-Fi connection in use, as a number that says nothing about its name or place. */
    private fun wifi(): Flow<Long?> = callbackFlow {
        val manager = context.getSystemService(ConnectivityManager::class.java)
        val callback = object : ConnectivityManager.NetworkCallback() {
            private var current: Network? = null

            override fun onAvailable(network: Network) {
                current = network
                trySend(network.networkHandle)
            }

            override fun onLost(network: Network) {
                // On the way from one to the next the old one ends last.
                if (network == current) trySend(null)
            }
        }
        val request = NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI).build()
        manager.registerNetworkCallback(request, callback)
        awaitClose { manager.unregisterNetworkCallback(callback) }
    }

    private companion object {
        const val SENSOR_PAUSE_MS = 25_000L
        const val REFUSED_PAUSE_MS = 60_000L
    }
}
