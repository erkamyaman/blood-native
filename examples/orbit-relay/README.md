# Orbit Relay

Pick a planet on the phone or step back and forward on the watch. Blood renders the planets and SwiftUI hosts both apps. Blood, the volcanic world after Earth, is fictional.

## Run on Apple silicon
Put Blood 0.0.30 and LLVM on your PATH. Use Xcode with iOS and watchOS 26 or newer runtimes. Boot one paired simulator set. Run from this directory.

    xcrun simctl list pairs
    export P="your iPhone simulator UDID"
    export W="your watch simulator UDID"
    bash compile-core.sh
    bash build.sh
    bash run.sh
    bash Demo/verify.sh

The simulator defaults to a Mac loopback link on UDP ports 51328 and 51329 because the WatchConnectivity service failed to activate here. Add --native-session to both launches to try Apple’s service. The --relay-demo argument enables simulator-only input from Documents/relay-action. Verification drives one side and checks both persisted selections. Preferences may take time to flush.

## Hardware
Open OrbitAtlas.xcodeproj, select AtlasPhone and configure your signing team and matching unique companion identifiers on both targets. Hardware uses WatchConnectivity messages and application context. Only unsigned hardware compilation was checked.

Run `bash compile-core.sh` before opening Xcode and after changing Blood code. It generates the bridging header and four arm64 libraries for the two simulator and two device targets.

## Recreate the [clip](../../docs/assets/orbit-relay.mp4)

The recording uses scripted selections on an iPhone Air and Apple Watch Series 12 (42 mm) simulator pair. The frame layout assumes these screen sizes.
With both simulators running from run.sh and ffmpeg installed, run the following. This replaces the capture files under /tmp/relay and Orbit-Relay.mp4 on your Desktop.

    swiftc Demo/Matte.swift -o /tmp/relay/matte
    for i in 0 1 2; do /tmp/relay/matte "$i"; done
    bash Demo/record.sh
    bash Demo/export.sh

## Credits

Planet maps, Earth clouds and Saturn ring textures by Solar System Scope, https://www.solarsystemscope.com/textures/ under CC BY 4.0, https://creativecommons.org/licenses/by/4.0/. The app projects, lights and blends these textures at runtime. Some maps are artistic reconstructions. Planet facts adapted from NASA Science, https://science.nasa.gov/solar-system/planets/.
