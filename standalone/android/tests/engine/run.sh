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
mkdir -p "$out/lib/arm64-v8a"
ndk="${ANDROID_NDK_HOME:?Set ANDROID_NDK_HOME}"
"$ndk"/toolchains/llvm/prebuilt/*/bin/clang --target=aarch64-linux-android28 -fPIC -shared -Wl,-z,max-page-size=16384 engine.c -o "$out/lib/arm64-v8a/libbloodnative.so"
javac --release 11 -classpath "$platform" -d "$out/classes" ../../src/dev/bloodnative/tour/Engine.java EngineTests.java
"$tools/d8" --min-api 28 --lib "$platform" --output "$out" "$out"/classes/dev/bloodnative/tour/*.class
"$tools/aapt2" link -I "$platform" --manifest AndroidManifest.xml -o "$out/test.apk"
(cd "$out" && zip -q test.apk classes.dex lib/arm64-v8a/libbloodnative.so)
"$tools/zipalign" -f 4 "$out/test.apk" "$out/aligned.apk"
keytool -genkeypair -keystore "$out/test.jks" -alias test -storepass android -keypass android -keyalg RSA -validity 1 -dname "CN=Device tests" >/dev/null 2>&1
"$tools/apksigner" sign --ks "$out/test.jks" --ks-pass pass:android --out "$out/tests.apk" "$out/aligned.apk"
"$tools/apksigner" verify "$out/tests.apk"
if [ "${1:-}" = "--build-only" ]; then echo "Built and verified engine test APK"; exit 0; fi
export ANDROID_SERIAL="${1:-${ANDROID_SERIAL:-emulator-5580}}"
case "$ANDROID_SERIAL" in emulator-*) ;; *) echo "Use an emulator for isolated engine tests" >&2; exit 1;; esac
adb install "$out/tests.apk"
trap 'adb uninstall dev.bloodnative.tour.enginetests >/dev/null; rm -rf "$out"' EXIT
for failure in 1 2 3 4 22 23; do
    adb shell am instrument -w -e closeFailure "$failure" dev.bloodnative.tour.enginetests/dev.bloodnative.tour.EngineTests | tee "$out/report"
    grep -q 'INSTRUMENTATION_CODE: -1' "$out/report"
done
