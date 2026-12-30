package online.fambrella.widget

import io.flutter.embedding.engine.plugins.FlutterPlugin
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import online.fambrella.core.FbCore

/** The bridge to Dart. Nothing else of this plugin needs Flutter. */
class FbWidgetPlugin : FlutterPlugin, MethodChannel.MethodCallHandler {
    private var methods: MethodChannel? = null
    private var scope: CoroutineScope? = null
    private var home: HomeScreen? = null

    override fun onAttachedToEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        home = WidgetPart.start(binding.applicationContext, FbCore.get(binding.applicationContext))
        scope = CoroutineScope(Dispatchers.Main.immediate)
        methods = MethodChannel(binding.binaryMessenger, "online.fambrella/widget").also { it.setMethodCallHandler(this) }
    }

    override fun onDetachedFromEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        methods?.setMethodCallHandler(null)
        methods = null
        scope?.cancel()
        scope = null
    }

    override fun onMethodCall(call: MethodCall, result: MethodChannel.Result) {
        val home = home
        if (call.method != "refresh" || home == null) return result.notImplemented()
        scope?.launch {
            home.refresh()
            result.success(null)
        }
    }
}
