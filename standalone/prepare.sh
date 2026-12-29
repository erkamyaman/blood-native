#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
work="${1:?Supply the target workspace path}"
src="${BLOOD_APP:-examples/tour}/src"
test -f "$src/package.blood" || { echo "Missing $src/package.blood" >&2; exit 1; }
case "$work" in
  "$PWD/.build/android/project"|"$PWD/.build/standalone/project"|"$PWD/.build/standalone/device/project") ;;
  "$PWD/.build/android-record/project"|"$PWD/.build/standalone-record/project") ;;
  *) echo "Expected a standalone build directory" >&2; exit 1 ;;
esac
mkdir -p "$work/.blood-native"
rm -rf "$work/src" "$work/.blood-native/native" "$work/.blood-native/host"
cp -R "$src" "$work/src"
cp -R blood/native standalone/host "$work/.blood-native/"
if [[ "$work" = *-record/project ]]; then
  [[ "${PLASMA_TRACE_PATH:-}" =~ ^[a-zA-Z0-9_./-]{1,160}$ ]] || exit 2
  host="$work/.blood-native/host/host.blood"
  sed 's/b[.]app[.]step(input, app[.]draw, app[.]on)/b.app.record_step(input, recorded_draw, app.on)/' standalone/host/host.blood > "$host"
  grep -Fq 'b.app.record_step(' "$host"
  cat standalone/recording/draw.blood.inc >> "$host"
  sed "s|TRACE_PATH|$PLASMA_TRACE_PATH|" standalone/recording/runtime.blood.inc > "$work/.blood-native/native/debug_trace.blood"
fi
echo 'Workspace { members: ["src", ".blood-native/native", ".blood-native/host"], toolchain: "0.0.26" }' > "$work/workspace.blood"
layout="$(dirname "$work")/layout"
mkdir -p "$layout"
rm -rf "$layout/src"
cp -R standalone/layout/{workspace.blood,src} "$layout/"
