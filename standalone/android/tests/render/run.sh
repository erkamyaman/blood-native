#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
sdk="${ANDROID_HOME:?Set ANDROID_HOME}"
tools="$sdk/build-tools/${BUILD_TOOLS:-36.0.0}"
platform="$sdk/platforms/android-36/android.jar"
export PATH="$JAVA_HOME/bin:$sdk/platform-tools:$PATH"
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
mkdir "$out/classes"
mkdir "$out/assets"
cp ../../../../examples/tour/assets/Anton.ttf "$out/assets/"
resources=()
classpath="$platform"
libs=()
python3 ../../../package.py build-kits "$out" "$out" android
sources=("$out/Kits.java" ../../src/dev/bloodnative/tour/{Accessibility,Renderer}.java RenderTests.java)
if [ "${PLASMA_MEDIA3:-0}" = 1 ]; then
  mkdir -p "$out/res/raw"
  cp ../../ZXing-LICENSE.txt "$out/assets/"
  cp ../../../../examples/tour/assets/drip.mp4 "$out/res/raw/"
  "$tools/aapt2" compile --dir "$out/res" -o "$out/res.zip"
  resources+=(-R "$out/res.zip")
  source ../../media3.sh
fi
"$tools/aapt2" link -I "$platform" --manifest AndroidManifest.xml -A "$out/assets" ${resources[@]+"${resources[@]}"} --auto-add-overlay -0 mp4 -o "$out/test.apk"
javac --release 11 -classpath "$classpath" -d "$out/classes" "${sources[@]}"
jar cf "$out/classes.jar" -C "$out/classes" .
libs+=("$out/classes.jar")
"$tools/d8" --min-api 28 --lib "$platform" --output "$out" "${libs[@]}"
(cd "$out" && zip -q test.apk classes*.dex)
"$tools/zipalign" -f 4 "$out/test.apk" "$out/aligned.apk"
keytool -genkeypair -keystore "$out/test.jks" -alias test -storepass android -keypass android -keyalg RSA -validity 1 -dname "CN=Device tests" >/dev/null 2>&1
"$tools/apksigner" sign --ks "$out/test.jks" --ks-pass pass:android --out "$out/tests.apk" "$out/aligned.apk"
"$tools/apksigner" verify "$out/tests.apk"
if [ "${1:-}" = "--build-only" ]; then echo "Built and verified renderer test APK"; exit 0; fi
export ANDROID_SERIAL="${1:-${ANDROID_SERIAL:-emulator-5580}}"
case "$ANDROID_SERIAL" in emulator-*) ;; *) echo "Use an emulator for isolated renderer tests" >&2; exit 1;; esac
adb install "$out/tests.apk"
trap 'adb uninstall dev.bloodnative.tour.rendertests >/dev/null; rm -rf "$out"' EXIT
adb shell am instrument -w dev.bloodnative.tour.rendertests/dev.bloodnative.tour.RenderTests | tee "$out/report"
grep -q 'INSTRUMENTATION_CODE: -1' "$out/report"
if [ "${PLASMA_MEDIA3:-0}" = 1 ]; then
  grep -q 'INSTRUMENTATION_RESULT: media=ExoPlayer rendered' "$out/report"
fi
