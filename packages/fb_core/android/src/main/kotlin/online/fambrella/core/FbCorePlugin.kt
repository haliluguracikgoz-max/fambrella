package online.fambrella.core

import android.app.Activity
import android.os.Build
import android.view.Window
import android.view.WindowManager
import io.flutter.embedding.engine.plugins.FlutterPlugin
import io.flutter.embedding.engine.plugins.activity.ActivityAware
import io.flutter.embedding.engine.plugins.activity.ActivityPluginBinding
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import java.time.Instant
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonObjectBuilder
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import online.fambrella.core.internal.CoreImpl

/** The bridge to `lib/src/fb_core.dart`. It only passes on; nothing here is needed while the app is closed. */
class FbCorePlugin : FlutterPlugin, ActivityAware, MethodChannel.MethodCallHandler, EventChannel.StreamHandler {
    private lateinit var core: CoreImpl
    private lateinit var methods: MethodChannel
    private lateinit var events: EventChannel
    private lateinit var scope: CoroutineScope
    private var listening: Job? = null
    private var activity: Activity? = null
    private var isPrivate = false
    private var isKeptOn = false

    override fun onAttachedToEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        core = FbCore.impl(binding.applicationContext)
        scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
        methods = MethodChannel(binding.binaryMessenger, "online.fambrella/core").also { it.setMethodCallHandler(this) }
        events = EventChannel(binding.binaryMessenger, "online.fambrella/core/events").also { it.setStreamHandler(this) }
    }

    override fun onDetachedFromEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        methods.setMethodCallHandler(null)
        events.setStreamHandler(null)
        core.setOpenLink(null)
        onCancel(null)
        scope.cancel()
    }

    // ------------------------------------------------------------------ the screen

    override fun onAttachedToActivity(binding: ActivityPluginBinding) {
        activity = binding.activity
        // Android may have made it anew while such a page is open.
        if (isPrivate) keepPrivate(true)
        if (isKeptOn) keepScreenOn(true)
    }

    override fun onReattachedToActivityForConfigChanges(binding: ActivityPluginBinding) = onAttachedToActivity(binding)

    override fun onDetachedFromActivityForConfigChanges() = onDetachedFromActivity()

    override fun onDetachedFromActivity() {
        activity = null
    }

    /** Whether the open page stays unreadable in the list of recent apps. */
    private fun keepPrivate(on: Boolean) {
        isPrivate = on
        val activity = activity ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            activity.setRecentsScreenshotEnabled(!on)
        } else {
            activity.window.switch(WindowManager.LayoutParams.FLAG_SECURE, on)
        }
    }

    /** Whether the screen stays on for as long as somebody can see the open page. */
    private fun keepScreenOn(on: Boolean) {
        isKeptOn = on
        activity?.window?.switch(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON, on)
    }

    private fun Window.switch(flag: Int, on: Boolean) = setFlags(if (on) flag else 0, flag)

    // ------------------------------------------------------------------ calls

    override fun onMethodCall(call: MethodCall, result: MethodChannel.Result) {
        scope.launch {
            try {
                result.success(carryOut(call).takeIf { it != Unit })
            } catch (e: CancellationException) {
                throw e
            } catch (_: NotImplementedError) {
                result.notImplemented()
            } catch (e: Exception) {
                result.error("fb_core", e.javaClass.simpleName, null)
            }
        }
    }

    private suspend fun carryOut(call: MethodCall): Any? = when (call.method) {
        "configure" -> core.configure(
            DeviceSession(call.need("apiBase"), call.need("deviceId"), call.need("deviceToken"), call.need("lang")),
        )
        "setLanguage" -> core.setLanguage(call.arguments as String)
        "clear" -> core.clear()
        "signedOutElsewhere" -> core.signedOutElsewhere()
        "pause" -> core.pause()
        "resume" -> core.resume()
        "paused" -> core.run {
            awaitReady()
            looksPaused.first()
        }
        "clockAhead" -> core.run {
            awaitReady()
            compareClocks()
            clockAhead.value
        }
        "linkState" -> json(core.link.value).toString()
        "linkDiary" -> buildJsonArray {
            for (entry in core.readDiary()) addJsonObject {
                put("at", Instant.ofEpochMilli(entry.at).toIso())
                put("event", entry.event)
                put("detail", entry.detail)
            }
        }.toString()
        "config" -> core.run {
            awaitReady()
            config.value?.raw?.toString()
        }
        "syncNow" -> core.syncNow()
        "takeLaunchLink" -> core.openings.take()
        "cancelNotification" -> withContext(Dispatchers.Default) { core.notifier.cancel(call.arguments as String) }
        "setOpenLink" -> core.setOpenLink(call.arguments as String?)
        "keepPrivate" -> keepPrivate(call.arguments as Boolean)
        "keepScreenOn" -> keepScreenOn(call.arguments as Boolean)
        "protection" -> {
            core.guards.refresh()
            json(core.guards.states.value).toString()
        }
        "backgroundLocationLabel" -> core.guards.backgroundLocationLabel()
        "nextStep" -> core.guards.nextStep(call.guard())
        "fix" -> core.guards.fix(call.guard())
        "openAppSettings" -> core.guards.openAppSettings()
        "snoozeReminder" -> core.reminders.snooze(call.need("id"), call.argument<Int>("minutes") ?: 10)
        "reminderDone" -> core.reminders.done(call.arguments as String)
        "reportActivity" -> core.reportActivity(ActivityKind.App, core.now())
        else -> throw NotImplementedError()
    }

    private fun MethodCall.need(name: String): String = requireNotNull(argument<String>(name)) { name }

    private fun MethodCall.guard(): Guard = requireNotNull(Guard.of(arguments as String?))

    // ------------------------------------------------------------------ events

    override fun onListen(arguments: Any?, sink: EventChannel.EventSink) {
        fun tell(kind: String, more: JsonObjectBuilder.() -> Unit = {}) = sink.success(
            buildJsonObject {
                put("kind", kind)
                more()
            }.toString(),
        )
        listening?.cancel()
        listening = scope.launch {
            fun <T> on(flow: Flow<T>, block: (T) -> Unit) = launch { flow.collect { block(it) } }
            on(core.envelopes) { tell("envelope") { put("envelope", it.raw) } }
            on(core.link) { tell("linkState") { put("state", json(it)) } }
            on(core.looksPaused) { tell("paused") { put("paused", it) } }
            on(core.clockAhead) { tell("clockAhead") { put("ms", it) } }
            on(core.config.filterNotNull()) { tell("config") { put("config", it.raw) } }
            on(core.guards.states) { tell("protection") { put("protection", json(it)) } }
            on(core.revoked) { tell("revoked") }
        }
        core.openings.listen { link -> scope.launch { tell("link") { put("link", link) } } }
    }

    override fun onCancel(arguments: Any?) {
        core.openings.listen(null)
        listening?.cancel()
        listening = null
    }

    private fun json(state: LinkState): JsonObject = buildJsonObject {
        put("connected", state.connected)
        put("since", state.since.toIso())
        put("reason", state.reason?.let { JsonPrimitive(it.id) } ?: JsonNull)
        put("heardAt", state.heardAt.toJson())
    }

    private fun json(states: Map<Guard, GuardState>): JsonObject = buildJsonObject {
        for ((guard, state) in states) put(guard.id, state.id)
    }
}
