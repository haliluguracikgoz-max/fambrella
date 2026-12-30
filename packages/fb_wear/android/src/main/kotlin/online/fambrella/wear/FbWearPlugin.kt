package online.fambrella.wear

import io.flutter.embedding.engine.plugins.FlutterPlugin
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import online.fambrella.core.FbCore

/** The bridge to Dart. Nothing else of this plugin needs Flutter. */
class FbWearPlugin : FlutterPlugin, MethodChannel.MethodCallHandler {
    private var methods: MethodChannel? = null
    private var scope: CoroutineScope? = null
    private var phone: WatchPhone? = null

    override fun onAttachedToEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        phone = WearPart.start(binding.applicationContext, FbCore.get(binding.applicationContext))
        scope = MainScope()
        methods = MethodChannel(binding.binaryMessenger, "online.fambrella/wear").also { it.setMethodCallHandler(this) }
    }

    override fun onDetachedFromEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        methods?.setMethodCallHandler(null)
        methods = null
        scope?.cancel()
        scope = null
    }

    override fun onMethodCall(call: MethodCall, result: MethodChannel.Result) {
        val phone = phone
        if (call.method != "state" || phone == null) return result.notImplemented()
        scope?.launch { result.success(phone.state()) }
    }
}
