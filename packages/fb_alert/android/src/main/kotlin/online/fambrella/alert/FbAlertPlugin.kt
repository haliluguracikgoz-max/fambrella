package online.fambrella.alert

import io.flutter.embedding.engine.plugins.FlutterPlugin
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel

/** The bridge to Dart. Nothing else of this plugin needs Flutter. */
class FbAlertPlugin : FlutterPlugin, MethodChannel.MethodCallHandler, EventChannel.StreamHandler {
    private var methods: MethodChannel? = null
    private var progress: EventChannel? = null

    override fun onAttachedToEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        methods = MethodChannel(binding.binaryMessenger, "online.fambrella/alert").also { it.setMethodCallHandler(this) }
        progress = EventChannel(binding.binaryMessenger, "online.fambrella/alert/sos").also { it.setStreamHandler(this) }
    }

    override fun onDetachedFromEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        methods?.setMethodCallHandler(null)
        progress?.setStreamHandler(null)
        methods = null
        progress = null
    }

    override fun onMethodCall(call: MethodCall, result: MethodChannel.Result) = result.notImplemented()

    override fun onListen(arguments: Any?, events: EventChannel.EventSink) = events.success(null)

    override fun onCancel(arguments: Any?) = Unit
}
