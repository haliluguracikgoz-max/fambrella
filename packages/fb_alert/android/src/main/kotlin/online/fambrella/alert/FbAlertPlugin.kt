package online.fambrella.alert

import io.flutter.embedding.engine.plugins.FlutterPlugin
import io.flutter.embedding.engine.plugins.activity.ActivityAware
import io.flutter.embedding.engine.plugins.activity.ActivityPluginBinding
import io.flutter.plugin.common.EventChannel
import io.flutter.plugin.common.MethodCall
import io.flutter.plugin.common.MethodChannel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import online.fambrella.alert.own.OwnerCheck
import online.fambrella.alert.own.OwnerLock
import online.fambrella.core.SosEnd
import online.fambrella.core.SosKind

/** The bridge to Dart. Nothing else of this plugin needs Flutter. */
class FbAlertPlugin : FlutterPlugin, ActivityAware, MethodChannel.MethodCallHandler, EventChannel.StreamHandler {
    private lateinit var part: AlertPart
    private lateinit var methods: MethodChannel
    private lateinit var progress: EventChannel
    private lateinit var scope: CoroutineScope
    private var listening: Job? = null
    private var screen: ActivityPluginBinding? = null
    private var lock: OwnerLock? = null

    override fun onAttachedToEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        part = AlertPart.get(binding.applicationContext)
        scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
        methods = MethodChannel(binding.binaryMessenger, "online.fambrella/alert").also { it.setMethodCallHandler(this) }
        progress = EventChannel(binding.binaryMessenger, "online.fambrella/alert/sos").also { it.setStreamHandler(this) }
    }

    override fun onDetachedFromEngine(binding: FlutterPlugin.FlutterPluginBinding) {
        methods.setMethodCallHandler(null)
        progress.setStreamHandler(null)
        part.way.showsInApp(false)
        onCancel(null)
        scope.cancel()
    }

    override fun onMethodCall(call: MethodCall, result: MethodChannel.Result) {
        scope.launch {
            try {
                result.success(carryOut(call).takeIf { it != Unit })
            } catch (e: CancellationException) {
                throw e
            } catch (_: NotImplementedError) {
                result.notImplemented()
            } catch (e: Exception) {
                result.error("fb_alert", e.javaClass.simpleName, null)
            }
        }
    }

    private suspend fun carryOut(call: MethodCall): Any? = when (call.method) {
        "startSos" -> part.startSos(SosKind.entries.first { it.id == call.argument<String>("kind") }, call.argument("note"))
        "endSos" -> part.endSos(requireNotNull(call.argument("id")), if (call.argument<Boolean>("mistake") == true) SosEnd.Mistake else SosEnd.Safe)
        "testSiren" -> part.testSiren((call.arguments as Number).toLong())
        "stopSound" -> part.stopSound()
        "emergencyNumber" -> part.emergencyNumber()
        "dialEmergency" -> part.dialler.emergency(screen?.activity ?: part.app)
        "sosPage" -> part.way.showsInApp(call.arguments == true)
        "startCrashCountdown" -> part.startCrashCountdown(drill = call.arguments == true)
        "confirmOwner" -> (lock?.ask(part.core.localized(part.app).getString(R.string.fb_alert_owner_title)) ?: OwnerCheck.Cancelled).id
        else -> throw NotImplementedError()
    }

    override fun onListen(arguments: Any?, events: EventChannel.EventSink) {
        listening?.cancel()
        listening = scope.launch { part.progress.collect { events.success(it?.toString()) } }
    }

    override fun onCancel(arguments: Any?) {
        listening?.cancel()
        listening = null
    }

    // The screen of the app. Only the phone's own lock needs it.

    override fun onAttachedToActivity(binding: ActivityPluginBinding) {
        val asking = OwnerLock(binding.activity)
        screen = binding
        lock = asking
        binding.addActivityResultListener { request, result, _ -> asking.onResult(request, result) }
    }

    override fun onDetachedFromActivity() {
        lock?.cancel()
        lock = null
        screen = null
    }

    override fun onReattachedToActivityForConfigChanges(binding: ActivityPluginBinding) = onAttachedToActivity(binding)

    override fun onDetachedFromActivityForConfigChanges() = onDetachedFromActivity()
}
