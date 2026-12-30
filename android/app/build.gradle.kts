// SPDX-License-Identifier: AGPL-3.0-or-later
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.ksp)
    alias(libs.plugins.room)
}

/** Puts the page the app carries (ADR 0029) under `web/` in the assets; nothing when it was not built. */
abstract class CopyWebPage
    @Inject
    constructor(
        private val files: FileSystemOperations,
    ) : DefaultTask() {
        @get:Internal
        abstract val page: DirectoryProperty

        // The service worker is left out: the files are already in the app.
        @get:InputFiles
        @get:PathSensitive(PathSensitivity.RELATIVE)
        val pageFiles: FileTree
            get() = page.asFileTree.matching { exclude("sw.js") }

        @get:OutputDirectory
        abstract val assets: DirectoryProperty

        @TaskAction
        fun copy() {
            files.delete { delete(assets) }
            files.copy {
                from(pageFiles)
                into(assets.dir("web"))
            }
        }
    }

android {
    namespace = "io.github.lifttracker.app"
    compileSdk {
        version =
            release(37) {
                minorApiLevel = 1
            }
    }

    defaultConfig {
        applicationId = "io.github.lifttracker.app"
        minSdk = 29
        targetSdk = 37
        // Release builds pass these from the git tag (see .github/workflows).
        versionCode = (findProperty("appVersionCode") as String?)?.toInt() ?: 1
        versionName = (findProperty("appVersionName") as String?) ?: "0.0.0-dev"
    }

    // Release signing comes from environment variables, set by the release workflow from
    // GitHub Secrets (see docs/releasing.md). Without them the release APK is unsigned.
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
            // Lets a debug build live next to the released app on the same phone.
            applicationIdSuffix = ".debug"
            versionNameSuffix = "-debug"
        }
        release {
            if (keystoreFile != null) signingConfig = signingConfigs.getByName("release")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
    }

    // Google Play would leave out the texts of the languages the phone does not use.
    bundle {
        language {
            enableSplit = false
        }
    }

    testOptions {
        unitTests.isReturnDefaultValues = true
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
        optIn.add("kotlin.uuid.ExperimentalUuidApi")
    }
}

// `npm run build:local` in web/ makes it (see the README); -PwebDist takes another folder.
val webPage = rootProject.layout.projectDirectory.dir(providers.gradleProperty("webDist").orElse("../web/dist-local"))

androidComponents {
    onVariants { variant ->
        val copy =
            tasks.register<CopyWebPage>("copy${variant.name.replaceFirstChar { it.uppercase() }}WebPage") {
                page.set(webPage)
            }
        variant.sources.assets?.addGeneratedSourceDirectory(copy, CopyWebPage::assets)
    }
}

room {
    schemaDirectory("$projectDir/schemas")
}

dependencies {
    implementation(project(":core"))

    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.activity.compose)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)

    implementation(platform(libs.compose.bom))
    implementation(libs.compose.ui)
    implementation(libs.compose.ui.tooling.preview)
    implementation(libs.compose.material3)
    implementation(libs.compose.material.icons)
    debugImplementation(libs.compose.ui.tooling)

    implementation(libs.androidx.health.connect)
    implementation(libs.kable.core)
    implementation(libs.androidx.work.runtime)
    // Proprietary, only to open the watch app (docs/adr/0040).
    implementation(libs.androidx.wear.remote.interactions)
    implementation(libs.play.services.wearable)
    constraints {
        // The library above asks for one of 2019, too old for the activity results the app uses.
        implementation(libs.androidx.fragment)
    }

    implementation(libs.room.runtime)
    implementation(libs.room.ktx)
    ksp(libs.room.compiler)

    testImplementation(libs.junit4)
    testImplementation(libs.kotlinx.coroutines.test)
}
