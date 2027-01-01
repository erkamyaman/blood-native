#!/bin/bash
set -eu
cd "$(dirname "$0")"
D=${D:-$HOME/Library/Developer/Xcode/DerivedData/OrbitRelayDemo}
: "${P:?Export the booted phone UDID}" "${W:?Export the booted watch UDID}"
app="$D/Build/Products/Release-iphonesimulator/AtlasPhone.app"
xcrun simctl install "$P" "$app"
xcrun simctl install "$W" "$app/Watch/OrbitAtlas.app"
id=dev.erkamyaman.OrbitRelay
mkdir -p /tmp/relay
xcrun simctl launch --terminate-running-process "$P" "$id" --relay-demo
xcrun simctl launch --terminate-running-process "$W" "$id.watchkitapp" --relay-demo
xcrun simctl get_app_container "$P" "$id" data > /tmp/relay/phone-path
xcrun simctl get_app_container "$W" "$id.watchkitapp" data > /tmp/relay/watch-path
