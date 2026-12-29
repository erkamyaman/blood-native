#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
mode=
case "${1:-}" in
    --preload|--large) mode="${1#--}"; shift ;;
esac
if (( $# > 1 )); then echo "Usage: $0 [--preload|--large] [emulator-serial]" >&2; exit 2; fi
serial="${1:-}"
if [[ -n "$serial" ]]; then
    [[ "$serial" =~ ^emulator-[0-9]+$ ]] || { echo "Specify an Android emulator serial" >&2; exit 2; }
    bin=("${ANDROID_NDK_HOME:?Set ANDROID_NDK_HOME}"/toolchains/llvm/prebuilt/*/bin)
elif [[ $(uname -s) != Darwin ]]; then
    echo "Use macOS or pass an arm64 Android emulator serial" >&2
    exit 2
fi
blood --version
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/.blood-native"
cp -R src "$work/"
cp -R ../../../blood/native ../../host "$work/.blood-native/"
sed 's@members: \["src"\]@members: ["src", ".blood-native/native", ".blood-native/host"]@' ../../layout/workspace.blood > "$work/workspace.blood"
if [[ -n "$serial" ]]; then
    (cd "$work" && blood build bn_host --release --emit cdylib --target android-arm64 -o libbloodapp.so)
    "${bin[0]}/clang" --target=aarch64-linux-android28 -Wall -Werror -I../../../packages/blood-native/ios main.c -L"$work" -lbloodapp -o "$work/probe"
    remote="/data/local/tmp/plasma-${work##*/}"
    adb -s "$serial" shell mkdir "$remote"
    trap 'adb -s "$serial" shell rm -rf "$remote" || true; rm -rf "$work"' EXIT
    adb -s "$serial" push "$work/probe" "$work/libbloodapp.so" "$remote/"
    adb -s "$serial" shell "cd $remote && chmod 700 probe && LD_LIBRARY_PATH=. ./probe $mode"
    exit 0
fi
(cd "$work" && blood build bn_host --release --emit staticlib -o libbloodapp.a)
clang -Wall -Werror -I../../../packages/blood-native/ios main.c "$work/libbloodapp.a" -o "$work/probe"
"$work/probe" "$mode"
