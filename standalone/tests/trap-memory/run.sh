#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
[[ $(uname -s) == Darwin ]] || { echo "This probe uses macOS malloc statistics" >&2; exit 2; }
blood --version
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/.blood-native"
cp -R src "$work/"
cp -R ../../../blood/native ../../host "$work/.blood-native/"
sed 's@members: \["src"\]@members: ["src", ".blood-native/native", ".blood-native/host"]@' ../../layout/workspace.blood > "$work/workspace.blood"
(cd "$work" && blood build bn_host --release --emit staticlib -o libbloodapp.a)
clang -Wall -Werror -I../../../packages/blood-native/ios main.c "$work/libbloodapp.a" -o "$work/probe"
"$work/probe"
