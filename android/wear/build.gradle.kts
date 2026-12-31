// SPDX-License-Identifier: AGPL-3.0-or-later
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
}

val firstWatchVersionCode = 100_000_000

android {
    namespace = "io.github.lifttracker.wear"
    compileSdk {
        version =
            release(37) {
                minorApiLevel = 1
            }
    }

    defaultConfig {
        // The same as the phone app: Google Play wants one id for both (docs/adr/0035).
        applicationId = "io.github.lifttracker.app"
        // Wear OS 4 or later (BLE notification API of Android 13).
        minSdk = 33
        targetSdk = 37
        // Google Play takes each code once among phone and watch: ours start far above the phone's.
        versionCode = firstWatchVersionCode + ((findProperty("appVersionCode") as String?)?.toInt() ?: 1)
        versionName = (findProperty("appVersionName") as String?) ?: "0.0.0-dev"
    }

    // Same release key as the phone app (see docs/releasing.md).
    val keystoreFile = System.getenv("LIFTTRACKER_KEYSTORE_FILE")
    signingConfigs {
        if (keystoreFile != null) {
            create("release") {
                storeFile = file(keystoreFile)
                storePassword = System.getenv("LIFTTRACKER_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("LIFTTRACKER_KEY_ALIAS")
                keyPassword = System.getenv("LIFTTRACKER_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
        }
        release {
            if (keystoreFile != null) signingConfig = signingConfigs.getByName("release")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
    }

    // Both languages in every install, as in the phone app.
    bundle {
        language {
            enableSplit = false
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

dependencies {
    implementation(project(":core"))

    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)

    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.wear.compose.material3)
    implementation(libs.wear.compose.foundation)
    implementation(libs.androidx.wear)
    implementation(libs.androidx.wear.ongoing)

    testImplementation(libs.junit4)
}
