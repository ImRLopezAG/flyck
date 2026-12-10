# Rules every app that bundles flyck gets in its release build.

# Play's in-app review library references a Play Services annotation that is only present at
# compile time; without this R8 stops a release build on the missing class.
-dontwarn com.google.android.gms.common.annotation.NoNullnessRewrite

# The app's generated subscriber list, which FlyckSubscriberRegistry finds by name.
-keep class dev.flyck.generated.FlyckSubscribers { *; }

# Nitro UI members PatchedNitroUi reaches by reflection, so a minified release build doesn't
# rename or strip them and a supported Nitro UI look unsupported. A test checks this list
# against every name the file reflects. Rules for a class the installed Nitro UI lacks match
# nothing.
-keep class com.margelo.nitroui.runtime.NitroRuntimeHost {
  public static ** INSTANCE;
  public ** obtain(android.content.Context, java.lang.String);
  public ** getRuntime();
  public void retain();
  public void release();
  public void setBundleFileProvider(kotlin.jvm.functions.Function1);
  public void setBundleLoadFailed(kotlin.jvm.functions.Function2);
}
-keep class com.margelo.nitro.renderer.MaterialSeed {
  public static ** INSTANCE;
  public void set(java.lang.Integer, boolean);
}
# `setActive` is internal to Nitro UI, so Kotlin compiles it under a module-suffixed name.
-keepclassmembers class com.margelo.nitroui.runtime.JSRuntime {
  void setActive*(boolean);
}
