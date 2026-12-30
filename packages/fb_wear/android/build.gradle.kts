import java.util.Base64

group = "online.fambrella.wear"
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
        classpath("org.jetbrains.kotlin:kotlin-serialization:$kotlinVersion")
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

// Not among the plugins above: there Gradle only knows what the app has loaded, and the app does not need this one.
apply(plugin = "org.jetbrains.kotlin.plugin.serialization")

// The same --dart-define that Dart reads, see docs/NATIVE.md "Build switches".
val health = (findProperty("dart-defines") as String?).orEmpty().split(',').none { String(Base64.getDecoder().decode(it)) == "FB_HEALTH=false" }

android {
    namespace = "online.fambrella.wear"
    compileSdk = 36
    resourcePrefix = "fb_"

    defaultConfig {
        minSdk = 26
        // A constant, so that nothing of it is left in the app when it is off.
        buildConfigField("boolean", "HEALTH", "$health")
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    sourceSets {
        getByName("main") { java.srcDirs("src/main/kotlin") }
        getByName("test") { java.srcDirs("src/test/kotlin") }
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
        unitTests.isIncludeAndroidResources = true
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    implementation(project(":fb_core"))
    implementation("com.google.android.gms:play-services-wearable:19.0.0")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.jetbrains.kotlin:kotlin-test-junit:2.2.20")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.10.2")
    testImplementation("org.robolectric:robolectric:4.18.1")
}
