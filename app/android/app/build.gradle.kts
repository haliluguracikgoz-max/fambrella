import com.android.build.api.artifact.SingleArtifact

plugins {
    id("com.android.application")
    id("kotlin-android")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

android {
    namespace = "online.fambrella.app"
    compileSdk = maxOf(36, flutter.compileSdkVersion)
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = JavaVersion.VERSION_17.toString()
    }

    defaultConfig {
        applicationId = "online.fambrella.app"
        minSdk = 26
        targetSdk = 36
        versionCode = flutter.versionCode
        versionName = flutter.versionName
        // For the links in src/health. The address comes from gradle.properties, as for fb_core.
        manifestPlaceholders["siteHost"] = providers.gradleProperty("fambrella.linkHost").get()
    }

    buildTypes {
        release {
            // The upload key is added when the first release is prepared.
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    bundle {
        // The language is chosen in the app. A phone that gets only its own one from Google Play
        // could not show the others in notifications and widgets.
        language { enableSplit = false }
    }
}

fun isOn(switch: String) = rootProject.extra[switch] != "false"

androidComponents {
    onVariants { variant ->
        // The links to medicines, health card and mood.
        if (isOn("FB_HEALTH")) {
            variant.sources.manifests.addStaticManifestFile("src/health/AndroidManifest.xml")
        }
        // What a library or a plugin of ours brings along for a part that is switched off.
        mapOf(
            "FB_BILLING" to "nobilling",
            "FB_SEND_SMS" to "nosms",
            "FB_SPECIAL_USE" to "nospecialuse",
        ).filterKeys { !isOn(it) }.values.forEach {
            variant.sources.manifests.addStaticManifestFile("src/$it/AndroidManifest.xml")
        }
        // RevenueCat ends a released app that carries a key of its Test Store.
        if (variant.buildType == "release") {
            val key = rootProject.extra["RC_KEY"] as String
            val refuse =
                tasks.register("check${variant.name.replaceFirstChar(Char::uppercase)}ShopKey") {
                    val isTest = key.startsWith("test_")
                    doLast {
                        if (isTest) {
                            throw GradleException(
                                "RC_KEY is a key of the Test Store. A release needs the public key of the app.",
                            )
                        }
                    }
                }
            tasks
                .matching { it.name == "preReleaseBuild" }
                .configureEach { dependsOn(refuse) }
        }
        val name = variant.name.replaceFirstChar(Char::uppercase)
        val check =
            tasks.register<CheckManifest>("check${name}Permissions") {
                manifest = variant.artifacts.get(SingleArtifact.MERGED_MANIFEST)
                forbidden =
                    buildList {
                        add("permission.CAMERA")
                        add("permission.READ_SMS")
                        add("permission.RECEIVE_SMS")
                        add("permission.READ_CONTACTS")
                        add("permission.READ_MEDIA_")
                        add("permission.QUERY_ALL_PACKAGES")
                        add("permission.AD_ID")
                        add("permission.USE_EXACT_ALARM")
                        add("permission.ACTIVITY_RECOGNITION")
                        add("isMonitoringTool")
                        add("com.amazon.")
                        if (!isOn("FB_SEND_SMS")) add("permission.SEND_SMS")
                        if (!isOn("FB_SPECIAL_USE")) {
                            add("permission.FOREGROUND_SERVICE_SPECIAL_USE")
                            add("specialUse")
                            add("PROPERTY_SPECIAL_USE")
                        }
                        if (!isOn("FB_BILLING")) add("vending.BILLING")
                    }
            }
        tasks
            .matching { it.name == "assemble$name" || it.name == "bundle$name" }
            .configureEach { dependsOn(check) }
    }
}

/** No build asks for more than docs/NATIVE.md promises, whatever a library brings along. */
abstract class CheckManifest : DefaultTask() {
    @get:InputFile
    @get:PathSensitive(PathSensitivity.NONE)
    abstract val manifest: RegularFileProperty

    @get:Input
    abstract val forbidden: ListProperty<String>

    @TaskAction
    fun check() {
        val file = manifest.get().asFile
        val text = file.readText()
        val found = forbidden.get().filter(text::contains)
        if (found.isNotEmpty()) {
            throw GradleException(
                "The merged manifest must not contain ${found.joinToString()}, see \"Never in any " +
                    "manifest\" in docs/NATIVE.md. The manifest merger report next to $file says " +
                    "which library brings it.",
            )
        }
    }
}

flutter {
    source = "../.."
}
