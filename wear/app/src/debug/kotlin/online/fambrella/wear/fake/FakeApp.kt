package online.fambrella.wear.fake

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import online.fambrella.wear.WatchApp
import online.fambrella.wear.app
import online.fambrella.wear.core.Event
import online.fambrella.wear.phone.PhoneLink

/** Debug builds can talk to a pretended phone. They start with the real one, and remember what was chosen last. */
class FakeApp : WatchApp() {
    private val scope: CoroutineScope = MainScope()
    private val kept by lazy { getSharedPreferences("fake", MODE_PRIVATE) }
    private val real get() = super.link
    val phone by lazy { FakePhone(scope) { core.on(it) } }

    var scene = Scene.REAL
        private set

    override val link: PhoneLink get() = if (scene == Scene.REAL) real else phone

    /** A test can put its own clock here. */
    var clock: () -> Long = System::currentTimeMillis

    override fun time(): Long = clock()

    override fun onCreate() {
        scene = Scene.entries.find { it.name == kept.getString("scene", null) } ?: Scene.REAL
        phone.play(scene, Samples(kept.getString("lang", null) ?: "tr", time()))
        super.onCreate()
    }

    /** [after]: time to put the watch to sleep before an alert arrives. */
    fun play(scene: Scene, lang: String, after: Long = 0) {
        this.scene = scene
        kept.edit().putString("scene", scene.name).putString("lang", lang).apply()
        val now = time()
        val samples = Samples(lang, now, turn = now.toString())
        phone.play(scene, samples)
        scope.launch {
            if (scene.summary(samples) == null) core.on(Event.SummaryGone)
            look()
            delay(after)
            scene.alert?.let { core.on(Event.AlertArrived(it(samples))) }
        }
    }
}

/** `adb shell am broadcast -a online.fambrella.wear.FAKE -n online.fambrella.app/online.fambrella.wear.fake.FakeOrder --es scene siren --es lang de --el after 5000` */
class FakeOrder : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val wanted = intent.getStringExtra("scene").orEmpty()
        val scene = Scene.entries.find { it.name.equals(wanted, ignoreCase = true) }
        if (scene == null) {
            resultData = "Scenes: " + Scene.entries.joinToString { it.name.lowercase() }
            return
        }
        (context.app as FakeApp).play(scene, intent.getStringExtra("lang") ?: "tr", intent.getLongExtra("after", 0))
        resultData = scene.about
    }
}
