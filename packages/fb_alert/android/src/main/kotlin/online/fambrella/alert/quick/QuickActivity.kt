package online.fambrella.alert.quick

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.widget.Toast
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import online.fambrella.alert.AlertPart
import online.fambrella.alert.own.SosActivity

/** What a shortcut does without a screen. Android wants one all the same, so it is gone before anything can be seen. */
internal class QuickActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val part = AlertPart.get(this)
        when (intent.action) {
            SILENT_SOS -> part.core.scope.launch { if (!part.startSilent()) SosActivity.start(part.app) }
            OK -> part.core.scope.launch {
                val said = part.sayOk() ?: return@launch
                withContext(Dispatchers.Main) { Toast.makeText(part.app, said, Toast.LENGTH_LONG).show() }
            }
        }
        finish()
    }

    companion object {
        const val SILENT_SOS = "online.fambrella.action.SILENT_SOS"
        const val OK = "online.fambrella.action.OK"

        fun intent(context: Context, action: String): Intent =
            Intent(action).setClass(context, QuickActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION)
    }
}
