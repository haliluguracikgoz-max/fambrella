package online.fambrella.core.internal.service

import android.app.Notification
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import online.fambrella.core.BuildConfig
import online.fambrella.core.FbCore
import online.fambrella.core.ServiceHost
import online.fambrella.core.ServiceWorker
import online.fambrella.core.internal.guarded
import online.fambrella.core.internal.store.Notes

/**
 * The one foreground service of the app. It keeps the process alive for the connection and gives the workers of the
 * other plugins a place to run.
 */
class FbCoreService : Service() {
    private val host get() = FbCore.impl(this).serviceHost

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        host.onStarted(this, again = intent == null)
        return START_STICKY
    }

    override fun onTaskRemoved(rootIntent: Intent?) = host.onTaskRemoved()

    override fun onDestroy() {
        host.onDestroyed(this)
        super.onDestroy()
    }
}

/** [ServiceHost]: starts [FbCoreService], brings it back and runs the workers in it. */
internal class ServiceHostImpl(
    private val context: Context,
    private val scope: CoroutineScope,
    private val elapsed: () -> Long,
    private val host: Host,
) : ServiceHost {
    /** What the service needs from the core. */
    interface Host : Notes {
        /** Whether the service should run at all. Called on the main thread, must not wait for anything. */
        fun wanted(): Boolean

        /** Whether Android would let the service use these types right now. Called on the main thread. */
        fun mayUse(types: Int): Boolean

        /** The permanent notification as it is now. */
        fun notification(): Notification

        /** Android did not let the service start. */
        fun onRefused(reason: String)

        /** The service runs. */
        fun onRunning()

        /** The service is gone although it should run; bring it back in [inMs]. */
        fun onGone(inMs: Long)
    }

    private val _running = MutableStateFlow(false)

    /** Whether anything should run at all. */
    private val allowed = MutableStateFlow(false)
    private val active = CopyOnWriteArrayList<ServiceWorker>()
    private val jobs = HashMap<String, Job>()
    private val tryAgain = MutableSharedFlow<Unit>(extraBufferCapacity = 1, onBufferOverflow = BufferOverflow.DROP_OLDEST)

    /** Only touched on the main thread. */
    private var service: FbCoreService? = null

    override val running: StateFlow<Boolean> = _running.asStateFlow()

    /** Every worker that was attached. */
    val workers = MutableStateFlow<List<ServiceWorker>>(emptyList())

    override fun attach(worker: ServiceWorker) {
        synchronized(jobs) {
            workers.value = workers.value.filter { it.id != worker.id } + worker
            jobs.put(worker.id, scope.launch { supervise(worker) })?.cancel()
        }
    }

    override fun wake(reason: String) {
        FbCore.impl(context).wakeUp(reason)
    }

    /** Starts the service unless it runs. Returns false when Android does not allow that or nobody wants it. */
    fun ensure(reason: String): Boolean {
        if (!host.wanted()) return false
        allowed.value = true
        if (_running.value) return true
        if (typesToStart() == 0) return false
        return try {
            ContextCompat.startForegroundService(context, Intent(context, FbCoreService::class.java))
            true
        } catch (e: RuntimeException) {
            // From Android 12 on an app without freedom from battery limits may not do this in the background.
            host.note("service refused", "$reason: ${e.javaClass.simpleName}")
            host.onRefused(reason)
            false
        }
    }

    /** Ends the service, because it is not wanted any more. */
    fun stop() {
        allowed.value = false
        end()
    }

    private fun end() {
        // Android ends the whole app when a service is stopped between asking for it and its first notification. In
        // that case it stops by itself, see [onStarted].
        if (_running.value) context.stopService(Intent(context, FbCoreService::class.java))
    }

    /** Permissions may have changed or the app is visible now: workers that Android refused may try again. */
    fun retryWorkers() {
        tryAgain.tryEmit(Unit)
    }

    // ------------------------------------------------------------------ from the service, on the main thread

    fun onStarted(started: FbCoreService, again: Boolean) {
        service = started
        if (!inForeground(typesToStart()) && !inForeground(if (OWN_TYPE != 0) OWN_TYPE else ONLY_TYPE)) {
            host.note("service refused", "foreground")
            service = null
            started.stopSelf()
            host.onRefused("foreground")
            return
        }
        if (!shouldRun()) {
            started.stopSelf()
            return
        }
        if (!_running.value) {
            host.note("service", if (again) "back" else "started")
            _running.value = true
        }
        host.onRunning()
        retryWorkers()
    }

    fun onTaskRemoved() {
        // Several makers end the whole app when it is wiped away from the list of recent apps.
        if (shouldRun()) host.onGone(SOON_MS)
    }

    fun onDestroyed(stopped: FbCoreService) {
        if (service !== stopped) return
        service = null
        _running.value = false
        if (shouldRun()) {
            host.note("service", "ended by Android")
            host.onGone(SOON_MS)
        }
    }

    private fun shouldRun() = host.wanted() && typesToStart() != 0

    /**
     * With a type of its own the service starts with that alone, and the workers add theirs. Without one it needs a
     * worker that brings its type from the first moment.
     */
    private fun typesToStart(): Int =
        if (OWN_TYPE != 0) typesOf(active) else typesOf(workers.value.filter { it.wanted.value && host.mayUse(it.serviceTypes) })

    private fun inForeground(types: Int): Boolean {
        val service = service ?: return false
        return try {
            ServiceCompat.startForeground(service, NOTIFICATION_ID, host.notification(), types)
            true
        } catch (_: RuntimeException) {
            false
        }
    }

    // ------------------------------------------------------------------ workers

    private suspend fun supervise(worker: ServiceWorker): Unit = coroutineScope {
        // Without a type of its own the service is there because of this worker, and one that needs no type does its
        // work for as long as Android lets the process live.
        val brings = OWN_TYPE == 0 && worker.serviceTypes != 0
        val alone = OWN_TYPE == 0 && worker.serviceTypes == 0
        if (brings) launch { combine(worker.wanted, allowed, Boolean::and).collect { if (it) withContext(Dispatchers.Main) { ensure(worker.id) } } }
        combine(worker.wanted, _running, allowed) { wanted, running, may -> wanted && (running || (alone && may)) }
            .distinctUntilChanged()
            .collectLatest { on ->
                if (!on) return@collectLatest
                active.addIfAbsent(worker)
                try {
                    keepRunning(worker)
                } finally {
                    active.remove(worker)
                    // Give back what only this worker needed, for example the type "location".
                    if (worker.serviceTypes != 0) scope.launch(Dispatchers.Main) {
                        val left = typesOf(active)
                        if (left != 0) inForeground(left) else end()
                    }
                    host.note("worker", "${worker.id} stopped")
                }
            }
    }

    private suspend fun keepRunning(worker: ServiceWorker) {
        var pause = FIRST_PAUSE_MS
        while (true) {
            if (!mayRun(worker)) {
                host.note("worker", "${worker.id} not allowed")
                withTimeoutOrNull(RETRY_MS) { tryAgain.first() }
                continue
            }
            val startedAt = elapsed()
            host.note("worker", "${worker.id} started")
            guarded({ host.note("worker", "${worker.id} failed: ${it.javaClass.simpleName}") }) { worker.run() }
            // It should not have ended: start it again, but not in a tight circle.
            if (elapsed() - startedAt > LONG_RUN_MS) pause = FIRST_PAUSE_MS
            delay(pause)
            pause = (pause * 2).coerceAtMost(LONGEST_PAUSE_MS)
        }
    }

    private suspend fun mayRun(worker: ServiceWorker): Boolean {
        if (worker.serviceTypes == 0) return true
        return withContext(Dispatchers.Main) {
            host.mayUse(worker.serviceTypes) && (inForeground(typesOf(active)) || run {
                // Android thinks otherwise. Without this step the service would lose what it had.
                inForeground(typesOf(active.filter { it !== worker }))
                false
            })
        }
    }

    private fun typesOf(workers: Collection<ServiceWorker>): Int = workers.fold(OWN_TYPE) { all, w -> all or w.serviceTypes }

    companion object {
        /** The id of the permanent notification. */
        const val NOTIFICATION_ID = 1

        /** The type that every worker may add. */
        private const val ONLY_TYPE = ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION

        /**
         * What the service is while no worker brings a type. 0 in a build without `FB_SPECIAL_USE`: then it runs only
         * while some worker does, for example while the position is shared.
         */
        private val OWN_TYPE = if (BuildConfig.SPECIAL_USE) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0
        private const val SOON_MS = 2_000L
        private const val FIRST_PAUSE_MS = 1_000L
        private const val LONGEST_PAUSE_MS = 5 * 60_000L
        private const val LONG_RUN_MS = 60_000L
        private const val RETRY_MS = 15 * 60_000L
    }
}
