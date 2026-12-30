package online.fambrella.location

import io.flutter.embedding.engine.plugins.FlutterPlugin
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel

/** The bridge to Dart. Nothing else of this plugin needs Flutter. */
class FbLocationPlugin : FlutterPlugin, MethodChannel.MethodCallHandler, EventChannel.StreamHandler {
    private var methods: MethodChannel? = null
    private var states: EventChannel? = null

    override fun onAttachedToEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        methods = MethodChannel(binding.binaryMessenger, "online.fambrella/location").also { it.setMethodCallHandler(this) }
        states = EventChannel(binding.binaryMessenger, "online.fambrella/location/state").also { it.setStreamHandler(this) }
    }

    override fun onDetachedFromEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        methods?.setMethodCallHandler(null)
        states?.setStreamHandler(null)
        methods = null
        states = null
    }

    override fun onMethodCall(call: MethodCall, result: MethodChannel.Result) = result.notImplemented()

    override fun onListen(arguments: Any?, events: EventChannel.EventSink) {
        events.success("""{"mode":"off"}""")
    }

    override fun onCancel(arguments: Any?) = Unit
}
