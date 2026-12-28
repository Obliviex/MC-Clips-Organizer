#!/bin/bash
# Builds the instant replay recorder (native/replay.swift) into vendor/replay.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p vendor/replay
swiftc -O -swift-version 5 -target arm64-apple-macosx14.0 native/replay.swift -o vendor/replay/replay
strip -x vendor/replay/replay
codesign --force --sign - vendor/replay/replay
