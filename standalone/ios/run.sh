#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source standalone/identity.sh
out="$PWD/.build/standalone"
platform="${PLASMA_IOS_PLATFORM:-iphonesimulator}"
if [ -n "${PLASMA_TRACE_PATH:-}" ]; then
  [[ "$platform" = iphonesimulator && "${BLOOD_BUILD_ONLY:-0}" = 0 ]] || exit 2
  out="$out-record"
fi
case "$platform" in
  iphoneos)
    out="$out/device"
    target=arm64-apple-ios17.4
    blood_target=ios-arm64
    ;;
  iphonesimulator)
    target=arm64-apple-ios17.4-simulator
    blood_target=ios-sim-arm64
    ;;
  *) exit 2 ;;
esac
sdk="$(xcrun --sdk "$platform" --show-sdk-path)"
app="$out/Tour.app"
mkdir -p "$out"
rm -rf "$app"
mkdir "$app"
work="$out/project"
standalone/prepare.sh "$work"
blood_flags=()
swift_flags=()
python3 standalone/package.py build-kits "$app_dir" "$out" ios
while read -r kit; do
  swift_flags+=(-D "WITHOUT_$kit")
done < "$out/disabled.txt"
swift_sources=()
for file in standalone/ios/*.swift; do
  name="${file##*/}"
  if [ "$name" = Storage.swift ]; then name=Services.swift; fi
  if ! grep -Fxq "${name%.swift}" "$out/disabled.txt"; then swift_sources+=("$file"); fi
done
while read -r radio; do
  swift_flags+=(-D "WITH_$radio")
  swift_sources+=("standalone/ios/radios/$radio.swift")
done < "$out/radios.txt"
opt=-O2
if [ "${PLASMA_COMPACT:-0}" = 1 ]; then
  blood_flags=(--opt z --lto full)
  swift_flags+=(-Osize -whole-module-optimization -Xlinker -dead_strip)
  opt=-Oz
fi
(cd "$out/layout" && blood build layout --release ${blood_flags[@]+"${blood_flags[@]}"} --rt-prefix bnl --emit staticlib --target "$blood_target" -o "$out/liblayout.a")
xcrun --sdk "$platform" clang -target "$target" -isysroot "$sdk" "$opt" -c standalone/layout/adapter.c -o "$out/adapter.o"
(cd "$work" && blood build bn_host --release ${blood_flags[@]+"${blood_flags[@]}"} --emit staticlib --target "$blood_target" -o "$out/libbloodapp.a")
if [ -f "$app_dir/plasma.json" ]; then
  python3 standalone/package.py ios "$app_dir" "$app"
else
  cp examples/tour/assets/{*.ttf,*.mp4,*.png,Anton-OFL.txt} "$app/"
  cp standalone/ios/Info.plist "$app/"
fi
cp standalone/ios/identifier.plist "$out/identifier.plist"
plutil -replace application-identifier -string "$ios_id" "$out/identifier.plist"
if [ -n "$slug" ]; then
  plutil -replace CFBundleIdentifier -string "$ios_id" "$app/Info.plist"
  plutil -replace CFBundleName -string "$slug" "$app/Info.plist"
  plutil -replace CFBundleURLTypes.0.CFBundleURLSchemes.0 -string "$scheme" "$app/Info.plist"
fi
link=()
if [ "$platform" = iphonesimulator ]; then
  link=(-Xlinker -sectcreate -Xlinker __TEXT -Xlinker __entitlements -Xlinker "$out/identifier.plist")
else
  plutil -insert CFBundleSupportedPlatforms -json '["iPhoneOS"]' "$app/Info.plist"
  plutil -insert UIDeviceFamily -json '[1]' "$app/Info.plist"
fi
if grep -qx enabled "$out/widget.txt"; then
  widget="$app/PlugIns/PlasmaWidget.appex"
  mkdir -p "$widget"
  python3 standalone/ios/widget/package.py "$out"
  swift_sources+=(standalone/ios/widget/{Snapshot,Commands}.swift)
  swift_flags+=(-D PLASMA_WIDGET)
  widget_link=()
  if [ "$platform" = iphonesimulator ]; then
    widget_link=(-Xlinker -sectcreate -Xlinker __TEXT -Xlinker __entitlements -Xlinker "$out/widget.plist")
  fi
  xcrun --sdk "$platform" swiftc -Osize -whole-module-optimization -application-extension -parse-as-library -Xlinker -e -Xlinker _NSExtensionMain -target "$target" -sdk "$sdk" standalone/ios/widget/{Snapshot,Widget}.swift ${widget_link[@]+"${widget_link[@]}"} -o "$widget/PlasmaWidget"
  if [ "$platform" = iphonesimulator ]; then codesign --force --sign - "$widget"; fi
fi
xcrun --sdk "$platform" swiftc ${swift_flags[@]+"${swift_flags[@]}"} -sdk "$sdk" -target "$target" -I standalone/layout -I packages/blood-native/ios -import-objc-header standalone/ios/Bridge.h "${swift_sources[@]}" "$out/adapter.o" "$out/libbloodapp.a" "$out/liblayout.a" ${link[@]+"${link[@]}"} -o "$app/Tour"
if [ "${PLASMA_COMPACT:-0}" = 1 ]; then
  cp "$app/Tour" "$out/Tour-unstripped"
  xcrun strip -Sx "$app/Tour"
fi
if [ "$platform" = iphoneos ]; then
  if grep -qx TagReader "$out/radios.txt"; then
    plutil -insert 'com\.apple\.developer\.nfc\.readersession\.formats' -json '["TAG"]' "$out/identifier.plist"
  fi
  xcrun vtool -show-build "$app/Tour" | grep -E 'platform IOS$'
  echo "Device build without provisioning or distribution signing: $app"
  exit 0
fi
codesign --force --sign - "$app"
if [ "${BLOOD_BUILD_ONLY:-0}" = 1 ]; then echo "$app"; exit 0; fi
device="${1:-booted}"
xcrun simctl install "$device" "$app"
xcrun simctl launch --terminate-running-process "$device" "$ios_id"
