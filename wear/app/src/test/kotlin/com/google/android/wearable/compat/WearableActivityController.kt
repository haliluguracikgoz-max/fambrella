package com.google.android.wearable.compat

import android.app.Activity
import android.os.Bundle
import java.io.FileDescriptor
import java.io.PrintWriter

/** Stands in for a class that only watches have. A test can put the screen to sleep with it and wake it again. */
@Suppress("unused", "UNUSED_PARAMETER")
class WearableActivityController(tag: String, activity: Activity, private val callback: AmbientCallback) {
    abstract class AmbientCallback {
        open fun onEnterAmbient(details: Bundle?) = Unit
        open fun onUpdateAmbient() = Unit
        open fun onExitAmbient() = Unit
        open fun onInvalidateAmbientOffload() = Unit
    }

    fun onCreate() = Unit

    fun onResume() {
        awake = this
    }

    fun onPause() {
        if (awake === this) awake = null
    }

    fun onStop() = Unit
    fun onDestroy() = Unit
    fun setAmbientEnabled() = Unit
    fun setAmbientOffloadEnabled(enabled: Boolean) = Unit
    fun setAutoResumeEnabled(enabled: Boolean) = Unit
    fun isAmbient() = false
    fun dump(prefix: String, fd: FileDescriptor, writer: PrintWriter, args: Array<String>) = Unit

    companion object {
        /** The one that keeps its page on the sleeping screen, or null: then the watch face would take over. */
        var awake: WearableActivityController? = null
            private set

        fun sleep() = checkNotNull(awake).callback.onEnterAmbient(null)
        fun wake() = checkNotNull(awake).callback.onExitAmbient()
    }
}
