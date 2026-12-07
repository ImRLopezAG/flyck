plugins {
  id("com.android.application")
  id("org.jetbrains.kotlin.android")
  id("com.margelo.nitroui")
}

android {
  namespace = "com.example.fixture"
}

dependencies {
  val runtime = project(":runtime")
  implementation(runtime)
}
