#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
sdk="$(xcrun --sdk iphonesimulator --show-sdk-path)"
target=arm64-apple-ios17.4-simulator
headers=../../../../packages/blood-native/ios
printf '#include "blood_app.h"\nextern int mode, steps, closes;\n' > "$work/Bridge.h"
xcrun --sdk iphonesimulator clang -isysroot "$sdk" -target "$target" -I"$headers" -c stub.c -o "$work/stub.o"
xcrun --sdk iphonesimulator swiftc -sdk "$sdk" -target "$target" -I "$headers" \
    -import-objc-header "$work/Bridge.h" ../../Wire.swift main.swift "$work/stub.o" -o "$work/traps"
for failure in 1 2 3 18 19 20; do
    xcrun simctl spawn "${1:-booted}" "$work/traps" "$failure"
done
