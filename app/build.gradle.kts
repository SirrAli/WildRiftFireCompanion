plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// The release key never lives in this repository. The release workflow (or a local
// build) points these variables at it; see RELEASING.md.
val releaseKeystore: String? = System.getenv("WRF_KEYSTORE_FILE")?.takeIf { it.isNotBlank() }

android {
    namespace = "com.wildriftfire.companion"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.wildriftfire.companion"
        minSdk = 26
        targetSdk = 34
        versionCode = 131
        versionName = "4.18.0-7.3i"
    }

    signingConfigs {
        if (releaseKeystore != null) {
            create("release") {
                storeFile = file(releaseKeystore)
                storePassword = System.getenv("WRF_KEYSTORE_PASSWORD")
                keyAlias = "wrf_release"
                // PKCS12 keystores use one password for the store and the key.
                keyPassword = System.getenv("WRF_KEYSTORE_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            // Without a key, assembleRelease produces an unsigned APK.
            signingConfig = signingConfigs.findByName("release")
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    // The tests of the floating window are shared too; each app only names its service and a sample build.
    sourceSets["test"].java.srcDir("../overlay/src/appTest/java")

    testOptions {
        unitTests.isIncludeAndroidResources = true
        // Maven Central itself sometimes refuses GitHub's servers, so the tests fetch Android from its mirror.
        unitTests.all {
            it.systemProperty(
                "robolectric.dependency.repo.url",
                "https://maven-central.storage-download.googleapis.com/maven2"
            )
        }
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    implementation(project(":overlay"))
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.11.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.robolectric:robolectric:4.14.1")
}
