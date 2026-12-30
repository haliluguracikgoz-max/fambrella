import java.util.Base64

group = "online.fambrella.alert"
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

// The build switches of docs/NATIVE.md, from the same --dart-define that Dart reads. Everything is on unless it says false.
val switches = (findProperty("dart-defines") as String?).orEmpty().split(',')
    .map { String(Base64.getDecoder().decode(it)) }
fun isOn(switch: String) = "$switch=false" !in switches

android {
    namespace = "online.fambrella.alert"
    compileSdk = 36
    resourcePrefix = "fb_"

    defaultConfig {
        minSdk = 26
        buildConfigField("boolean", "SEND_SMS", "${isOn("FB_SEND_SMS")}")
        buildConfigField("boolean", "HEALTH", "${isOn("FB_HEALTH")}")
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
        getByName("debug") { java.srcDirs("src/debug/kotlin") }
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
        unitTests.isIncludeAndroidResources = true
        // Pictures of the screens, made by the tests.
        unitTests.all { it.systemProperty("fb.shots", layout.buildDirectory.dir("shots").get().asFile.path) }
    }
}

// Without the switch the permission is not in the app at all: Google Play forbids what is only switched off.
if (isOn("FB_SEND_SMS")) {
    androidComponents.onVariants { it.sources.manifests.addStaticManifestFile("src/sms/AndroidManifest.xml") }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
}

dependencies {
    implementation(project(":fb_core"))

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.18.1")
    testImplementation("org.jetbrains.kotlin:kotlin-test-junit:2.2.20")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.10.2")
}
