#!/bin/bash
set -eu
cd "$(dirname "$0")"
mkdir -p Lib
root="$PWD"
cd src
for sdk in ios watchos; do
    for kind in simulator device; do
        target="arm64-apple-${sdk}26.0"
        if [ "$kind" = simulator ]; then target="$target-simulator"; out=$sdk; else out=$sdk-device; fi
        blood build orbit --release --emit staticlib --target "$target" -o "$root/Lib/$out.a" --emit-header "$root/Game.h"
    done
done
