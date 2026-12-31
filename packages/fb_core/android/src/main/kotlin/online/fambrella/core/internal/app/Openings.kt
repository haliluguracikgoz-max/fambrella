package online.fambrella.core.internal.app

import android.app.Activity
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import online.fambrella.core.BuildConfig
import online.fambrella.core.FbCore
import online.fambrella.core.internal.Links

/** Brings links to the Flutter app, wherever they come from: notifications, widgets, the website, other apps. */
internal class Openings(private val app: Context) {
    private var waiting: String? = null
    private var listener: ((String) -> Unit)? = null

    /** The app has asked for the link that opened it, and does not ask again. */
    private var asked = false

    /** Opens the app at a path. [tag] is the notification it hangs on. */
    fun intent(link: String, tag: String?): PendingIntent = PendingIntent.getActivity(
        app, 0,
        Intent(app, FbOpenActivity::class.java)
            // Makes every link different for Android, which does not look at the extras.
            .setData(Uri.fromParts("fb", "$link#${tag.orEmpty()}", null))
            .putExtra(FbOpenActivity.LINK, link)
            .putExtra(FbOpenActivity.TAG, tag)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    /** A link was opened. The app gets it right away when it listens, and otherwise when it asks. */
    fun opened(link: String) {
        val tell = synchronized(this) { listener.also { if (it == null) waiting = link } }
        tell?.invoke(link)
    }

    /** The link that opened the app, once. */
    @Synchronized
    fun take(): String? = waiting.also {
        waiting = null
        asked = true
    }

    /** From now on the app hears about links, or not any more. */
    fun listen(block: ((String) -> Unit)?) {
        val missed = synchronized(this) {
            listener = block
            if (block == null) asked = false
            waiting.takeIf { asked }?.also { waiting = null }
        }
        missed?.let { block?.invoke(it) }
    }

    /** Brings the app to the front, or starts it. */
    fun show(from: Context) {
        val intent = app.packageManager.getLaunchIntentForPackage(app.packageName) ?: return
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        runCatching { from.startActivity(intent) }
    }
}

/** Invisible. Hands a link of our own to the app and ends. */
open class FbOpenActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val core = FbCore.impl(this)
        // What another app has put into its intent is not even looked at: some of it cannot be read without a crash.
        core.onOpen(this, link(intent), if (trusted) intent.getStringExtra(TAG) else null)
        finish()
    }

    /** False when the intent may come from another app. */
    internal open val trusted get() = true

    internal open fun link(intent: Intent): String? = intent.getStringExtra(LINK)

    internal companion object {
        const val LINK = "link"
        const val TAG = "tag"
    }
}

/** The same for links from outside: `fambrella://…` and `https://…` of our website. */
class FbLinkActivity : FbOpenActivity() {
    override val trusted get() = false

    override fun link(intent: Intent): String? = intent.dataString
}

/** The path of a link, or null when it is none of ours. */
internal fun ownPath(link: String?): String? = Links.normalize(link, BuildConfig.LINK_HOST)

/** The page behind a link, to compare it with another one. */
internal fun pageOf(link: String?): String? = ownPath(link)?.let(Links::page)
