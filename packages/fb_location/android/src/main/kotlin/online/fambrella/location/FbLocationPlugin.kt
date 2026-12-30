package online.fambrella.location

import io.flutter.embedding.engine.plugins.FlutterPlugin
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import java.time.Duration
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/** The bridge to Dart. Nothing else of this plugin needs Flutter. */
class FbLocationPlugin : FlutterPlugin, MethodChannel.MethodCallHandler, EventChannel.StreamHandler {
    private var methods: MethodChannel? = null
    private var states: EventChannel? = null
    private var hub: Hub? = null
    private var scope: CoroutineScope? = null
    private var listening: Job? = null

    override fun onAttachedToEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        hub = LocationPart.hub(binding.applicationContext)
        scope = MainScope()
        methods = MethodChannel(binding.binaryMessenger, "online.fambrella/location").also { it.setMethodCallHandler(this) }
        states = EventChannel(binding.binaryMessenger, "online.fambrella/location/state").also { it.setStreamHandler(this) }
    }

    override fun onDetachedFromEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        methods?.setMethodCallHandler(null)
        states?.setStreamHandler(null)
        scope?.cancel()
        methods = null
        states = null
        scope = null
        hub = null
    }

    override fun onMethodCall(call: MethodCall, result: MethodChannel.Result) {
        val hub = hub ?: return result.success(null)
        when (call.method) {
            "refresh" -> {
                hub.refresh()
                result.success(null)
            }
            "current" -> scope?.launch(Dispatchers.Main) {
                val timeout = Duration.ofMillis((call.arguments as? Number)?.toLong() ?: 10_000)
                result.success(hub.current(timeout)?.toJson()?.toString())
            }
            else -> result.notImplemented()
        }
    }

    override fun onListen(arguments: Any?, events: EventChannel.EventSink) {
        val hub = hub ?: return
        listening?.cancel()
        listening = scope?.launch { hub.outlook.collect { events.success(it.toJson()) } }
    }

    override fun onCancel(arguments: Any?) {
        listening?.cancel()
        listening = null
    }
}
