#!/bin/bash
set -euo pipefail
router_root="$(cd "$(dirname "$0")/../.." && pwd)"
check_root="$(mktemp -d /tmp/flyck-telemetry-android.XXXXXX)"
trap 'rm -rf "$check_root"' EXIT
sources=("$router_root/android/src/main/java/com/margelo/nitro/flyck_telemetry/TelemetrySentry.kt" "$router_root"/test/native/telemetry-android/*.kt)
if command -v kotlinc >/dev/null; then
  kotlinc "${sources[@]}" -include-runtime -d "$check_root/check.jar"
  java -jar "$check_root/check.jar" "$check_root/cache"
else
  # The Android toolchain can supply its cached Kotlin compiler and runtime without an installation.
  : "${KOTLIN_COMPILER_CLASSPATH:?Set KOTLIN_COMPILER_CLASSPATH to the Android toolchain compiler jars, or install kotlinc}"
  java -cp "$KOTLIN_COMPILER_CLASSPATH" org.jetbrains.kotlin.cli.jvm.K2JVMCompiler -no-stdlib -no-reflect -classpath "$KOTLIN_COMPILER_CLASSPATH" "${sources[@]}" -d "$check_root/check.jar"
  java -cp "$check_root/check.jar:$KOTLIN_COMPILER_CLASSPATH" com.margelo.nitro.flyck_telemetry.ConsentChecksKt "$check_root/cache"
fi
