import org.jetbrains.kotlin.gradle.dsl.JvmTarget
import java.time.Duration
import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

// The phone and the watch only hear each other when both apps carry the same signature. Release builds therefore use
// the key of the phone app: a key.properties file outside the repository, in the form Flutter uses. Debug builds share
// the debug key of the machine anyway.
val keyFile = providers.environmentVariable("FAMBRELLA_KEY_PROPERTIES").orNull?.let(::file)
    ?: rootProject.file("../app/android/key.properties")
val keys = Properties().apply { if (keyFile.exists()) keyFile.inputStream().use(::load) }

android {
    namespace = "online.fambrella.wear"
    compileSdk = 36

    defaultConfig {
        applicationId = "online.fambrella.app"
        minSdk = 30
        targetSdk = 36
        // Phone and watch share one store listing, so their version codes must never meet: the watch counts from here.
        versionCode = 500_000_000 + 1
        versionName = "0.1.0"
    }

    androidResources {
        localeFilters += listOf("en", "tr", "fr", "de", "es", "pt", "ar")
    }

    signingConfigs {
        if (keys.isNotEmpty()) {
            create("release") {
                storeFile = keyFile.parentFile.resolve(keys.getProperty("storeFile"))
                storePassword = keys.getProperty("storePassword")
                keyAlias = keys.getProperty("keyAlias")
                keyPassword = keys.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.findByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    // The app speaks the language chosen on the phone, which can differ from the one of the watch.
    bundle { language { enableSplit = false } }

    testOptions {
        unitTests.isIncludeAndroidResources = true
        unitTests.all { test ->
            test.maxHeapSize = "1536m"
            test.maxParallelForks = 1
            // A test that hangs would keep everybody else on this machine waiting.
            test.timeout.set(Duration.ofMinutes(if (providers.gradleProperty("shots").isPresent) 25 else 8))
            // Pictures of every screen: ./gradlew testDebugUnitTest -Pshots --tests '*.shots.*' (-Ponly=home for some)
            if (providers.gradleProperty("shots").isPresent) {
                test.systemProperty("roborazzi.test.record", "true")
                providers.gradleProperty("only").orNull?.let { test.systemProperty("shots.only", it) }
            } else {
                test.exclude("**/shots/**")
            }
        }
    }

    lint {
        warningsAsErrors = false
        abortOnError = true
        // A library of Google Play services names an old version of it. This app has no fragments.
        disable += "InvalidFragmentVersionForActivityResult"
    }
}

kotlin {
    compilerOptions { jvmTarget.set(JvmTarget.JVM_17) }
}

dependencies {
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.kotlinx.coroutines.play)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.androidx.core)
    implementation(libs.androidx.splash)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.compose)
    implementation(libs.compose.ui)
    implementation(libs.compose.foundation)
    implementation(libs.compose.animation)
    implementation(libs.wear.compose.material3)
    implementation(libs.wear.compose.foundation)
    implementation(libs.wear.compose.navigation)
    implementation(libs.wear.ambient)
    implementation(libs.wear.ongoing)
    implementation(libs.wear.phone.interactions)
    implementation(libs.wear.remote.interactions)
    implementation(libs.wear.tiles)
    implementation(libs.wear.protolayout)
    implementation(libs.wear.protolayout.material3)
    implementation(libs.wear.complications)
    implementation(libs.play.wearable)

    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.robolectric)
    testImplementation(libs.roborazzi)
    testImplementation(libs.roborazzi.compose)
    testImplementation(libs.androidx.test.ext.junit)
    testImplementation(libs.androidx.test.espresso)
    testImplementation(libs.compose.ui.test)
    debugImplementation(libs.compose.ui.test.manifest)
    // For the pictures of the tile and the watch face. Only the libraries of a build bring their resources along.
    debugImplementation(libs.wear.tiles.renderer)
    debugImplementation(libs.wear.complications.rendering)
}
