// SPDX-License-Identifier: AGPL-3.0-or-later
pluginManagement {
    repositories {
        google()
        // Maven Central through its primary host (some mirrors of repo.maven.apache.org lag behind).
        maven("https://repo1.maven.org/maven2/")
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        // Maven Central through its primary host (some mirrors of repo.maven.apache.org lag behind).
        maven("https://repo1.maven.org/maven2/")
        mavenCentral()
    }
}

rootProject.name = "lifttracker"

include(":core")
include(":app")
include(":wear")
