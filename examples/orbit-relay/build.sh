#!/bin/bash
set -eu
cd "$(dirname "$0")"
D=${D:-$HOME/Library/Developer/Xcode/DerivedData/OrbitRelayDemo}
mkdir -p "$(dirname "$D")"
xcodebuild -project OrbitAtlas.xcodeproj -scheme AtlasPhone -configuration Release -destination 'generic/platform=iOS Simulator' -derivedDataPath "$D" CODE_SIGNING_ALLOWED=NO build > "$D.log" 2>&1 || { grep -E 'error:|undefined symbol|not found' "$D.log"|head -10; exit 1; }
echo OK
