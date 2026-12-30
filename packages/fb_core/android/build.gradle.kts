import java.util.Base64

group = "online.fambrella.core"
version = "1.0"

buildscript {
    val kotlinVersion = "2.2.20"
    repositories {
        google()
        mavenCentral()
    }
    dependencies {
        classpath("com.android.tools.build:gradle:8.11.1")
        classpath("org.jetbrains.kotlin:kotlin-gradle-plugin:$kotlinVersion")
    }
}

allprojects {
    repositories {
        google()
        mavenCentral()
    }
}

plugins {
    id("com.android.library")
    id("kotlin-android")
}

// What is left out of this build, for example --dart-define=FB_HEALTH=false. See docs/NATIVE.md "Build switches".
val defines = (findProperty("dart-defines") as String?).orEmpty().split(',').filter(String::isNotEmpty)
    .map { String(Base64.getDecoder().decode(it)) }
val health = "FB_HEALTH=false" !in defines
val billing = "FB_BILLING=false" !in defines
val specialUse = "FB_SPECIAL_USE=false" !in defines

// The website whose links open the app. Another address: -Pfambrella.linkHost=… or gradle.properties of the app.
val linkHost = (findProperty("fambrella.linkHost") as String?) ?: "www.fambrella.online"

android {
    namespace = "online.fambrella.core"
    compileSdk = 36
    resourcePrefix = "fb_"

    defaultConfig {
        minSdk = 26
        manifestPlaceholders["fbLinkHost"] = linkHost
        buildConfigField("String", "LINK_HOST", "\"$linkHost\"")
        buildConfigField("boolean", "SPECIAL_USE", "$specialUse")
        consumerProguardFiles("consumer-rules.pro")
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    sourceSets {
        getByName("main") {
            java.srcDirs("src/main/kotlin", if (health) "src/health/kotlin" else "src/nohealth/kotlin")
            if (health) res.srcDirs("src/health/res")
        }
        getByName("test") { java.srcDirs("src/test/kotlin") }
    }

    buildFeatures {
        buildConfig = true
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
        unitTests.isIncludeAndroidResources = true
    }
}

androidComponents {
    onVariants { variant ->
        for ((part, isOn) in listOf("health" to health, "billing" to billing, "specialUse" to specialUse)) {
            if (isOn) variant.sources.manifests.addStaticManifestFile("src/$part/AndroidManifest.xml")
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    // The other plugins see these through fb_core.
    api("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    api("org.jetbrains.kotlinx:kotlinx-serialization-json:1.9.0")
    api("androidx.core:core-ktx:1.17.0")
    api("androidx.startup:startup-runtime:1.2.0")

    implementation("com.squareup.okhttp3:okhttp:5.3.2")
    implementation("androidx.work:work-runtime:2.11.2")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.18.1")
    testImplementation("org.jetbrains.kotlin:kotlin-test-junit:2.2.20")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.10.2")
}
