package online.fambrella.wear

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.wear.remote.interactions.RemoteActivityHelper

/**
 * Shows Fambrella in the store of the phone, to install it there. Nothing comes of it when the phone is out of reach
 * by now; the watch goes on saying what is missing.
 */
fun openStoreOnPhone(context: Context) {
    val store = Uri.parse("market://details?id=${context.packageName}")
    RemoteActivityHelper(context).startRemoteActivity(Intent(Intent.ACTION_VIEW, store).addCategory(Intent.CATEGORY_BROWSABLE))
}
