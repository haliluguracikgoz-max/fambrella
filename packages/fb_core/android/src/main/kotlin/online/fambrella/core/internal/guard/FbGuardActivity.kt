package online.fambrella.core.internal.guard

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.SystemClock
import online.fambrella.core.FbCore
import online.fambrella.core.Guard

/**
 * An invisible screen above the app. It asks for a permission or opens a page of the settings, and ends as soon as
 * the person is back, so that the app knows when to look again.
 */
class FbGuardActivity : Activity() {
    private val guards get() = FbCore.impl(this).guards
    private var guard: Guard? = null
    private var ticket = 0
    private var askedAt = 0L
    private var explained = false
    private var opened = false
    private var onTop = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        guard = Guard.of(intent.getStringExtra(GUARD))
        ticket = intent.getIntExtra(TICKET, 0)
        val way = if (intent.hasExtra(GUARD)) guard?.let(guards::way) else GuardWay.Open(GuardWay.Page.App)
        // After a restart of the process nobody waits any more.
        if (way == null || savedInstanceState != null) return finish()
        if (way is GuardWay.Ask) ask(way.permissions) else open(guards.intents(way))
    }

    private fun ask(permissions: List<String>) {
        askedAt = SystemClock.elapsedRealtime()
        explained = permissions.any(::shouldShowRequestPermissionRationale)
        requestPermissions(permissions.toTypedArray(), 1)
    }

    private fun open(pages: List<Intent>) {
        opened = true
        for (page in pages) {
            // A page may be missing on this phone, or closed to other apps. One of them wants to know who asks.
            if (runCatching { @Suppress("DEPRECATION") startActivityForResult(page, 2) }.isSuccess) return
        }
        finish()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, results)
        val refused = permissions.filterIndexed { i, _ -> results.getOrNull(i) != PackageManager.PERMISSION_GRANTED }
        val forGood = refused.filter { !shouldShowRequestPermissionRationale(it) }
        // Android answers at once when it will not show the dialog any more.
        val noDialog = SystemClock.elapsedRealtime() - askedAt < NO_DIALOG_MS
        if (forGood.isNotEmpty() && (noDialog || explained)) {
            guards.onRefusedForGood(forGood)
            if (noDialog) {
                // The person pressed a button and nothing has appeared: lead them to the settings right away.
                val next = guard?.let(guards::way)
                if (next is GuardWay.Open) return open(guards.intents(next))
            }
        }
        finish()
    }

    override fun onResume() {
        super.onResume()
        onTop = true
        // This also happens for a moment before the page covers this screen. Whoever is still on top a little later
        // is back from it.
        if (opened) window.decorView.postDelayed({ if (onTop) finish() }, SETTLE_MS)
    }

    override fun onPause() {
        super.onPause()
        onTop = false
    }

    override fun onDestroy() {
        super.onDestroy()
        guards.onBack(ticket)
    }

    override fun finish() {
        super.finish()
        @Suppress("DEPRECATION")
        overridePendingTransition(0, 0)
    }

    companion object {
        private const val GUARD = "guard"
        private const val TICKET = "ticket"
        private const val NO_DIALOG_MS = 400L
        private const val SETTLE_MS = 600L

        /** Without a [guard] it opens the page with everything the app may do. */
        fun intent(context: Context, guard: Guard?, ticket: Int): Intent =
            Intent(context, FbGuardActivity::class.java).putExtra(TICKET, ticket).apply { if (guard != null) putExtra(GUARD, guard.id) }
    }
}
