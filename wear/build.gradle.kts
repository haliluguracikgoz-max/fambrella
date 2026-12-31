plugins {
    alias(libs.plugins.android.application) apply false
    // Not applied anywhere: it puts this Kotlin version on the build's classpath, which is the one
    // the Kotlin support built into the Android plugin then uses.
    alias(libs.plugins.kotlin.jvm) apply false
    alias(libs.plugins.kotlin.compose) apply false
    alias(libs.plugins.kotlin.serialization) apply false
}
