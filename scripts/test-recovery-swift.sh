#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
swiftc packages/tasks/ios/ResumableDownload.swift packages/tasks/test/Recovery.swift -o "$work/transfers"
"$work/transfers"
swiftc packages/updates/ios/Updates{Store,Client}.swift packages/updates/test/Recovery.swift -o "$work/updates"
"$work/updates"
