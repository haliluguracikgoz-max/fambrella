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
        consumerProguardFiles("consumer-rules.pro")
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    sourceSets {
        getByName("main") { java.srcDirs("src/main/kotlin") }
        getByName("test") { java.srcDirs("src/test/kotlin") }
    }

    buildFeatures {
        buildConfig = true
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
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
    testImplementation("org.jetbrains.kotlin:kotlin-test-junit:2.2.20")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.10.2")
}
