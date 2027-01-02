plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.wildriftfire.preview"
    compileSdk = 34
    defaultConfig {
        applicationId = "com.wildriftfire.companion.preview"
        minSdk = 26
        targetSdk = 34
        versionCode = 5
        versionName = "5.0.0-alpha.5"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }
    buildFeatures { compose = true }
    composeOptions { kotlinCompilerExtensionVersion = "1.5.14" }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("generated/previewAssets"))
    packaging { resources.excludes += "/META-INF/{AL2.0,LGPL2.1}" }
}

val preparePreviewAssets by tasks.registering(Sync::class) {
    from(project(":app").file("src/main/assets")) {
        include("master_wr_7.3g.json", "icons/**")
    }
    // CI stages only the two versioned item icons referenced by the existing
    // catalog. Local builds can run offline with the labelled missing-icon fallback.
    from(layout.buildDirectory.dir("downloadedPreviewAssets")) { include("icons/ddragon_3036.png", "icons/ddragon_2501.png") }
    from(rootProject.file("tests/ability-texts.json"))
    into(layout.buildDirectory.dir("generated/previewAssets"))
}
tasks.named("preBuild").configure { dependsOn(preparePreviewAssets) }

dependencies {
    implementation("androidx.activity:activity-compose:1.9.0")
    implementation("androidx.javascriptengine:javascriptengine:1.0.0")
    implementation("androidx.compose.foundation:foundation:1.6.8")
    implementation("androidx.compose.animation:animation:1.6.8")
    implementation("androidx.compose.material:material-icons-core:1.6.8")
    implementation("androidx.compose.material3:material3:1.2.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
    androidTestImplementation("androidx.test.ext:junit:1.2.1")
    androidTestImplementation("androidx.test:runner:1.6.1")
    androidTestImplementation("androidx.compose.ui:ui-test-junit4:1.6.8")
    debugImplementation("androidx.compose.ui:ui-test-manifest:1.6.8")
}

val prepareNativeEngine by tasks.registering {
    val web = rootProject.layout.projectDirectory.dir("web")
    val bridge = layout.projectDirectory.file("src/main/engine/bridge.js")
    val out = layout.buildDirectory.file("generated/nativeEngine/wrf_engine.js")
    inputs.file(web.file("page.html"))
    inputs.dir(web.dir("engine"))
    inputs.file(bridge)
    outputs.file(out)
    doLast {
        val names = Regex("""^\s*/\* @include (engine/[^ ]+\.js) \*/\s*$""", RegexOption.MULTILINE)
            .findAll(web.file("page.html").asFile.readText()).map { it.groupValues[1] }.toList()
        require(names.contains("engine/analysis.js") && names.contains("engine/state.js"))
        out.get().asFile.apply {
            parentFile.mkdirs()
            writeText("globalThis.wrfCompute = (function() { 'use strict'; const IS_OVERLAY_MODE = false;\n" +
                names.joinToString("\n") { web.file(it).asFile.readText() } + "\n" +
                bridge.asFile.readText() + "\n})();")
        }
    }
}
android.sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("generated/nativeEngine"))
tasks.named("preBuild").configure { dependsOn(prepareNativeEngine) }

// Compare the Android runtime to the precise stable source/database included
// in the current checkout, even after an independently merged Daily Sync.
val prepareNativeParity by tasks.registering(Exec::class) {
    val out = layout.buildDirectory.file("generated/nativeParity/wrf_engine_runtime_expected.json")
    inputs.dir(rootProject.file("web/engine"))
    inputs.file(rootProject.file("web/page.html"))
    inputs.file(rootProject.file("app/src/main/assets/master_wr_7.3g.json"))
    inputs.files(rootProject.file("scripts/native_engine_parity.mjs"), rootProject.file("scripts/load_engine.mjs"), rootProject.file("scripts/build_page.mjs"))
    outputs.file(out)
    workingDir(rootProject.projectDir)
    commandLine("node", "scripts/native_engine_parity.mjs", out.get().asFile.absolutePath)
}
android.sourceSets["androidTest"].assets.srcDir(layout.buildDirectory.dir("generated/nativeParity"))
tasks.named("preBuild").configure { dependsOn(prepareNativeParity) }
