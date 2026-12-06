# Rules every app that bundles nitro-router gets in its release build.

# Play's in-app review library references a Play Services annotation that is only present at
# compile time; without this R8 stops a release build on the missing class.
-dontwarn com.google.android.gms.common.annotation.NoNullnessRewrite
