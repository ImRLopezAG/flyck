#!/usr/bin/env bash
# CI only: build the minimal app's native code for the runner's own architecture and route
# C/C++ compiles through ccache. A build-only check gains nothing from a second ABI or
# simulator slice; both runners are Apple silicon, so arm64 is the one that is compiled.
set -euo pipefail
platform="${1:?platform}"
brew install ccache >/dev/null
cache_dir="$HOME/.cache/ccache"
mkdir -p "$cache_dir"
{
  echo "CCACHE_DIR=$cache_dir"
  echo "CCACHE_MAXSIZE=2G"
  # The app is scaffolded into a fresh mkdtemp directory every run; hash paths relative to
  # the temporary root so identical sources hit between runs.
  # "/" because the runner's TMPDIR resolves through /private, so a narrower base misses.
  echo "CCACHE_BASEDIR=/"
  echo "CCACHE_LOGFILE=$HOME/.cache/ccache.log"
  echo "CCACHE_NOHASHDIR=true"
  echo "CCACHE_SLOPPINESS=pch_defines,time_macros,include_file_mtime,include_file_ctime,modules,clang_index_store,system_headers"
  echo "CCACHE_COMPILERCHECK=content"
} >> "$GITHUB_ENV"
tools="$HOME/.cache/ccache-bin"
mkdir -p "$tools"
if [ "$platform" = android ]; then
  {
    echo "ORG_GRADLE_PROJECT_nitroUIAbis=arm64-v8a"
    # CMake (3.17+) reads these as defaults for CMAKE_<LANG>_COMPILER_LAUNCHER.
    echo "CMAKE_C_COMPILER_LAUNCHER=ccache"
    echo "CMAKE_CXX_COMPILER_LAUNCHER=ccache"
  } >> "$GITHUB_ENV"
else
  for tool in clang clang++; do
    printf '#!/bin/sh\nexec ccache "$(xcrun -f %s)" "$@"\n' "$tool" > "$tools/$tool"
    chmod +x "$tools/$tool"
  done
  xcconfig="$tools/ci.xcconfig"
  cat > "$xcconfig" <<XC
ARCHS = arm64
ONLY_ACTIVE_ARCH = YES
COMPILER_INDEX_STORE_ENABLE = NO
CC = $tools/clang
CXX = $tools/clang++
LD = $(xcrun -f clang)
LDPLUSPLUS = $(xcrun -f clang++)
CLANG_ENABLE_EXPLICIT_MODULES = NO
XC
  # Xcode compiles with Clang modules, which ccache only caches in depend mode.
  echo "CCACHE_DEPEND=true" >> "$GITHUB_ENV"
  echo "XCODE_XCCONFIG_FILE=$xcconfig" >> "$GITHUB_ENV"
  cat "$xcconfig"
fi
