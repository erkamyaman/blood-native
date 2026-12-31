#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
source standalone/identity.sh
root="$PWD"
out="$root/.build/android"
if [ -n "${PLASMA_TRACE_PATH:-}" ]; then
  [[ "${1:-}" = emulator-* && "${BLOOD_BUILD_ONLY:-0}" = 0 ]] || exit 2
  out="$out-record"
fi
sdk="${ANDROID_HOME:?Set ANDROID_HOME}"
tools="$sdk/build-tools/${BUILD_TOOLS:-36.0.0}"
platform="$sdk/platforms/android-36/android.jar"
ndk="${ANDROID_NDK_HOME:?Set ANDROID_NDK_HOME}"
bin="$(echo "$ndk"/toolchains/llvm/prebuilt/*/bin)"
export PATH="$JAVA_HOME/bin:$sdk/platform-tools:$PATH"
lib="$out/apk/lib/arm64-v8a"
work="$out/project"
rm -rf "$out/apk" "$out/assets" "$out/res" "$out/res.zip"
mkdir -p "$lib" "$work/.blood-native" "$out/res/raw" "$out/assets"
standalone/prepare.sh "$work"
python3 standalone/package.py build-kits "$app_dir" "$out" android
classpath="$platform"
libs=()
sources=("$out/Kits.java")
for file in standalone/android/src/dev/bloodnative/tour/*.java; do
  if [[ "$file" != */QR.java ]]; then sources+=("$file"); fi
done
for radio in BluetoothLE TagReader; do
  if grep -Fxq "$radio" "$out/radios.txt"; then
    sources+=("standalone/android/radios/$radio.java")
  else
    sources+=("standalone/android/no-radios/$radio.java")
  fi
done
if grep -Fxq Camera "$out/disabled.txt"; then
  sources+=(standalone/android/no-camera/QR.java)
else
  standalone/android/qr.sh "$out"
  classpath="$classpath:$out/zxing.jar"
  libs+=("$out/zxing.jar")
  sources+=(standalone/android/src/dev/bloodnative/tour/QR.java)
fi
if [ "${#libs[@]}" -gt 0 ] || [ "${PLASMA_MEDIA3:-0}" = 1 ]; then
  cp standalone/android/ZXing-LICENSE.txt "$out/assets/"
fi
compression=-q
blood_flags=()
layout="$lib/liblayout.so"
engine="$lib/libbloodapp.so"
link=(-O2 -L"$lib" -lbloodapp -llayout)
if [ "${PLASMA_COMPACT:-0}" = 1 ]; then
  compression=-9q
  blood_flags=(--opt z --lto full)
  link=(-Oz -ffunction-sections -fdata-sections -L"$lib" -lbloodapp -llayout -Wl,--gc-sections,--icf=safe,--version-script=standalone/android/exports.map)
fi
(cd "$out/layout" && blood build layout --release ${blood_flags[@]+"${blood_flags[@]}"} --rt-prefix bnl --emit cdylib --target android-arm64 -o "$layout")
rm -rf "$out/classes"
mkdir "$out/classes"
(cd "$work" && blood build bn_host --release ${blood_flags[@]+"${blood_flags[@]}"} --emit cdylib --target android-arm64 -o "$engine")
"$bin/clang" --target=aarch64-linux-android28 -Ipackages/blood-native/ios -Istandalone/layout -fPIC -shared -Wl,-z,max-page-size=16384 standalone/android/bridge.c standalone/layout/adapter.c -Wl,--no-undefined "${link[@]}" -lm -llog -o "$lib/libbloodnative.so"
if [ "${PLASMA_COMPACT:-0}" = 1 ]; then
  mkdir -p "$out/symbols"
  cp "$lib"/*.so "$out/symbols/"
  "$bin/llvm-strip" --strip-unneeded "$lib"/*.so
fi
resources=()
if grep -qx enabled "$out/widget.txt"; then
  "$tools/aapt2" compile --dir standalone/android/widget/res -o "$out/res.zip"
  resources=(-R "$out/res.zip")
  gen="$out/widget-gen"
  if [ "${PLASMA_MEDIA3:-0}" = 1 ]; then gen="$out/media3/gen"; else resources+=(--java "$gen"); fi
  mkdir -p "$gen"
  sources+=(standalone/android/widget/PlasmaWidget.java "$gen/dev/bloodnative/tour/R.java")
else
  sources+=(standalone/android/no-widget/PlasmaWidget.java)
fi
manifest=standalone/android/AndroidManifest.xml
if [ -f "$app_dir/plasma.json" ]; then
  python3 standalone/package.py android "$app_dir" "$out"
  mv "$out/AndroidManifest.xml" "$out/profile.xml"
  manifest="$out/profile.xml"
else
  cp examples/tour/assets/*.mp4 "$out/res/raw/"
  cp examples/tour/assets/{*.ttf,*.png,Anton-OFL.txt} "$out/assets/"
  "$tools/aapt2" compile --dir "$out/res" -o "$out/res.zip"
  resources=(-R "$out/res.zip")
fi
sed -e "s/android:scheme=\"bloodtour\"/android:scheme=\"$scheme\"/" -e "s/android:label=\"Blood Tour\"/android:label=\"${slug:-Blood Tour}\"/" "$manifest" > "$out/AndroidManifest.xml"
if [ -n "${PLASMA_TRACE_PATH:-}" ]; then
  sed -i.bak 's/<application /<application android:debuggable="true" /' "$out/AndroidManifest.xml"
fi
if [ "${PLASMA_MEDIA3:-0}" = 1 ]; then
  if grep -Fxq FilmView "$out/disabled.txt"; then
    echo 'Include the video kit to build with Media3.' >&2
    exit 2
  fi
  source standalone/android/media3.sh
fi
"$tools/aapt2" link -I "$platform" --manifest "$out/AndroidManifest.xml" --rename-manifest-package "$android_id" -A "$out/assets" ${resources[@]+"${resources[@]}"} --auto-add-overlay -0 mp4 -o "$out/unsigned.apk"
javac --release 11 -classpath "$classpath" -d "$out/classes" "${sources[@]}"
jar cf "$out/classes.jar" -C "$out/classes" .
libs+=("$out/classes.jar")
if [ "${PLASMA_COMPACT:-0}" = 1 ] && [ "${PLASMA_MEDIA3:-0}" != 1 ]; then
  java -cp "$tools/lib/d8.jar" com.android.tools.r8.R8 --release --pg-conf standalone/android/compact.pro --pg-conf "$out/services.pro" --min-api 28 --lib "$platform" --output "$out/apk" "${libs[@]}"
else
  "$tools/d8" --min-api 28 --lib "$platform" --output "$out/apk" "${libs[@]}"
fi
(cd "$out/apk" && zip "$compression" -r "$out/unsigned.apk" classes*.dex lib)
"$tools/zipalign" -f 4 "$out/unsigned.apk" "$out/aligned.apk"
key="$out/debug.keystore"
if [ ! -f "$key" ]; then
  keytool -genkeypair -keystore "$key" -alias tour -storepass android -keypass android -keyalg RSA -validity 3650 -dname "CN=Tour Debug"
fi
"$tools/apksigner" sign --ks "$key" --ks-pass pass:android --out "$out/Tour.apk" "$out/aligned.apk"
"$tools/apksigner" verify "$out/Tour.apk"
if [ "${BLOOD_BUILD_ONLY:-0}" = 1 ]; then echo "$out/Tour.apk"; exit 0; fi
export ANDROID_SERIAL="${1:-${ANDROID_SERIAL:-emulator-5580}}"
adb install --no-incremental -r "$out/Tour.apk"
adb shell am start -W -S -n "$android_id/dev.bloodnative.tour.MainActivity"
