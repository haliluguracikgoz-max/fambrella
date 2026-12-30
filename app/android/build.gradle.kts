import java.util.Base64

allprojects {
    repositories {
        google()
        mavenCentral()
    }
}

// The build switches of docs/NATIVE.md. Flutter hands over every --dart-define in the property
// `dart-defines`, so manifests and resources follow the same definition as the screens. A plugin
// reads findProperty("FB_HEALTH") != "false"; without this app everything is on.
val dartDefines =
    (findProperty("dart-defines") as String?)
        .orEmpty()
        .split(",")
        .filter(String::isNotEmpty)
        .associate {
            val define = String(Base64.getDecoder().decode(it))
            define.substringBefore("=") to define.substringAfter("=")
        }
for (switch in listOf("FB_HEALTH", "FB_SEND_SMS", "FB_SPECIAL_USE", "FB_BILLING")) {
    extra[switch] = if (dartDefines[switch] == "false") "false" else "true"
}
extra["RC_KEY"] = dartDefines["RC_KEY"].orEmpty()

val newBuildDir: Directory =
    rootProject.layout.buildDirectory
        .dir("../../build")
        .get()
rootProject.layout.buildDirectory.value(newBuildDir)

subprojects {
    val newSubprojectBuildDir: Directory = newBuildDir.dir(project.name)
    project.layout.buildDirectory.value(newSubprojectBuildDir)
}
subprojects {
    project.evaluationDependsOn(":app")
}

tasks.register<Delete>("clean") {
    delete(rootProject.layout.buildDirectory)
}
