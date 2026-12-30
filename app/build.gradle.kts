plugins {
    id("com.android.application")
}

android {
    namespace = "com.asateer.poolassist"
    compileSdk = 34

    packaging {
        jniLibs {
            // Extract bundled executable to nativeLibraryDir. Android 10+ allows
            // execution of code packaged in the APK, unlike writable app data.
            useLegacyPackaging = true
            keepDebugSymbols += "**/libstockfish.so"
        }
    }
    buildToolsVersion = "35.0.0"
    defaultConfig {
        // Keep the same application ID as the previously built Pool Assist APK,
        // so this package can update it instead of replacing the original game.
        applicationId = "com.asateer.poolassist.local"
        minSdk = 23
        targetSdk = 34
        versionCode = 47
        versionName = "5.7-live-site-pool-chess-v47-adapter-fix"
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}



dependencies {
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
}
