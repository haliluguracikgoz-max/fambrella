package online.fambrella.alert.sos

import android.util.Log
import online.fambrella.alert.BuildConfig

/** Where the time goes between the finger on the button and "Ailene ulaştı". Only a debug build says so. */
internal fun trace(what: String) {
    if (BuildConfig.DEBUG) Log.i("FbAlert", "sos: $what")
}
