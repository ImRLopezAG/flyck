# Rules every app that bundles flyck gets in its release build.

# Play's in-app review library references a Play Services annotation that is only present at
# compile time; without this R8 stops a release build on the missing class.
-dontwarn com.google.android.gms.common.annotation.NoNullnessRewrite

# The app's generated subscriber list, which FlyckSubscriberRegistry finds by name.
-keep class dev.flyck.generated.FlyckSubscribers { *; }
