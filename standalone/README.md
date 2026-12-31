# Blood Native Plasma

Run the same app on the iPhone simulator and an Android emulator. The compiler reads the app's Blood files directly. The two hosts call the same [Blood entry points](host/host.blood) and apply the resulting operations using [Blood layout](layout/README.md) and native views. No Node, JavaScript bundle, Metro, Expo, React Native or Gradle is needed for either build.

Blood Native Plasma includes the native hosts and the local `plasma` command. Both ship as source in the Blood Native repository. Existing Expo apps keep their usual entry point.

## Build without installing

From the repository root, add the local tool to your current shell.

```sh
export PATH="$PWD/standalone:$PATH"
plasma doctor ios
plasma doctor android
plasma build ios
plasma build ios-sim
plasma build android
```

The doctor checks local tool paths and the Blood version. An iOS build targets an arm64 iPhone and writes `.build/standalone/device/Tour.app`. It needs provisioning and signing before installation. The simulator build writes `.build/standalone/Tour.app`. Android produces a debug-signed arm64 APK at `.build/android/Tour.apk`. These commands leave installed apps alone.

## Check an Expo project

Run `plasma expo examples/tour` from the repository root. Replace `examples/tour` with your project directory. Add `--json` for a machine-readable report. The command reads direct Expo package names from package.json locally and leaves the project untouched.

The report lists possible permissions in `reviewPermissions`. Check which features you use before declaring any. For example, camera capture does not by itself require audio recording.

A partial match means a related native operation exists. Check each call, permission and platform before porting it to Blood. Unmapped packages need manual review. The scan cannot see imports, aliases, transitive dependencies or build plugins. Keep the Expo host for APIs and cloud services your app still depends on.

For example, `expo-sensors` suggests the devices and services kits. Declare motion access and request a single reading with `sensors.acceleration`, `sensors.gyroscope` or `sensors.magnetometer`. See the [units and error codes](ios/README.md#app-display-and-speech). Both platforms also expose `locale.calendar`, `screen.orientation` and `battery.lowPower`.

## Home screen widget

The [widget counter](widget/src/main.blood) publishes a title and value. Start the app, tap **Add one**, then add **widgetcounter** from the home screen widget gallery. Tap the widget to reopen the app. **Clear widget** removes the saved text and leaves an empty widget on the home screen.

```sh
plasma run ios standalone/widget
plasma run android standalone/widget emulator-5580
```

Add `"widget": true` to your app’s `plasma.json` and rebuild. This works with `"kits": []`. The default build skips the widget. From your Blood message handler, use `cmds.widget("Today", "${s.count}")` to replace the snapshot. Use `cmds.clear_widget()` to clear it.

All instances share one snapshot. Keep the title within 64 UTF-16 code units and the value within 256. Longer updates are rejected. The text can be visible to anyone looking at the device. Only publish public information. The snapshot survives quitting the app. Save the counter separately if it should also survive a restart.

Android uses a resizable home screen widget. iOS supports small and medium WidgetKit widgets. iOS schedules refreshes, so the previous value may remain visible for a while.

For an iPhone device build, provision both the app and its `.widget` extension with the same App Group, `group.<app bundle identifier>`. Sign the embedded `PlugIns/PlasmaWidget.appex` first and the containing app second, using the matching profiles and entitlements. The device build is unsigned. The simulator build includes the shared group automatically.

Run `standalone/tests/widget.sh android`, `standalone/tests/widget.sh ios-sim` or `standalone/tests/widget.sh ios` to check the example and its packaged widget without installing it.

## Smaller builds

Use the compact profile for a release candidate. Keep the standard build for development. Both profiles use the same native controls.

```sh
plasma build --compact android firstapp
plasma build --compact ios-sim firstapp
plasma build --compact ios firstapp
```

The compact profile optimizes Blood for size with full link-time optimization. Android uses R8 to remove unused QR library code. The Media3 option keeps D8 for its dependency set. iOS uses Swift whole-module optimization and removes unreachable code at link time. Both platforms strip symbols before signing. Save the matching unstripped binaries from the Android build's `symbols/` folder or the iOS build's `Tour-unstripped` file alongside the build.

Run `standalone/tests/compact/run.sh android`, `ios-sim` or `ios` to compare the same counter with and without this profile. The test expects at least a 15% reduction. It checks both APK bytes and unpacked contents on Android, and file bytes inside the app bundle on iOS. Profile your own app before distribution because smaller code can change execution speed.

### Read device preferences

With the services kit, call these methods with an empty argument list on either platform.

| Method | Result |
| --- | --- |
| `locale.preferences` | JSON with direction (ltr or rtl), region, currency code and a metric flag. Missing codes are empty strings. |
| `screen.fontScale` | Current text size scale relative to the platform default |
| `clipboard.hasText` | Whether the pasteboard advertises text, without requesting the text contents |
| `sensors.available` | JSON flags for acceleration, gyroscope and magnetometer. Enable the devices kit and declare motion access. Availability does not imply authorization. |

For local number formatting, pass a number and one of `decimal`, `percent` or `currency` to `locale.format`. For example, `[0.25, "percent"]` displays 25% in US English. Currency uses the current locale and never converts amounts.

### Start with just the essentials

From the repository root with Plasma on your PATH, create a counter and check its Android size against a 300,000 byte budget.

```sh
plasma create --minimal firstapp
plasma kits firstapp
plasma build --compact android firstapp
plasma size .build/android/Tour.apk --max-bytes 300000 --json
```

The minimal starter writes `{"kits":[]}` to `plasma.json`. Omit the field to keep all kits. Add only the features your app uses, for example `{"kits":["database","pickers"]}`. The complete list is `audio`, `biometrics`, `camera`, `compose`, `database`, `devices`, `imageOps`, `liquid`, `pickers`, `services`, `vector` and `video`.

Camera and QR scanning share one kit. Declaring a camera, microphone or biometrics permission includes the corresponding camera, audio or biometrics kit. Motion, location and notifications include `devices`, which also includes `services` for motion readings. Choose `services` on its own for HTTP requests, storage, files, clipboard, device information, speech and screen controls. Selecting a kit alone grants no permissions. Run `plasma kits firstapp` to check the effective list.

iOS excludes unused kit sources. On Android use compact builds with R8 to remove unused classes. Standard D8 builds and Media3 builds can retain disabled code. Media3 requires the video kit. The compact test also checks that the minimal counter saves another 15% over compact with all kits.

Use `plasma size` with an APK or an iOS .app directory to see the five largest files. The budget applies to APK bytes or the sum of regular files in the bundle. An overrun exits with status 1. Omit `--json` for human-readable output.

For a local browser preview run `plasma preview firstapp` or specify a port with `plasma preview firstapp 4894`. This uses Node and the Blood web toolchain. Check platform services and permissions in the native app.

## Create an app

```sh
plasma create firstapp
plasma run ios firstapp "$IOS_UDID"
plasma run android firstapp emulator-5580
```

Open `firstapp/src/main.blood` to edit the counter and run the command again. The name starts with a lowercase letter and accepts up to 40 lowercase letters and digits. The launcher refuses to overwrite an existing folder. Choose a unique name. The generated `plasma.name` sets the display name, the development ID `dev.bloodnative.plasma.firstapp` and the URL scheme `plasmafirstapp`. Two folders with the same name in this file target the same installation.

## Try Tour

Use Blood 0.0.28. Each target compiles the layout package from this checkout. Android downloads ZXing Core 3.5.3 from Maven Central and verifies its SHA-256 for QR decoding.

* **iOS** requires Apple silicon, Xcode and a booted arm64 iPhone simulator with iOS 17.4 or later.
* **Android** requires JDK 21, SDK platform 36, build tools 36.0.0, platform tools, the NDK (tested with 27.1.12297006), zip and an arm64 emulator. Set JAVA_HOME, ANDROID_HOME and ANDROID_NDK_HOME. Pass the emulator serial from `adb devices`.

From the repository root, choose one of these commands.

```sh
plasma run ios
plasma run android examples/tour emulator-5580
```

If multiple simulators are running, use `plasma run ios examples/tour "$IOS_UDID"`. To try a second app, run `standalone/run ios examples/counter` or `standalone/run android examples/counter emulator-5580`. Tap More twice, then Less. The counter should show 1. Run the original command again to restore Tour.

Use a unique `plasma.name` for each app to keep its identity stable. Outside Tour, an unnamed app gets its own development identifier and URL scheme based on its resolved folder path. Moving the folder changes both. Unnamed apps use `plasmalocal-<hash>`. Regenerate development links that used `plasmalocal<hash>` before the separator was added. The app ID stays the same. Data from the old shared Tour container stays there and is not migrated.

## Android video with ExoPlayer

Plasma uses Android MediaPlayer by default. Set `PLASMA_MEDIA3=1` when building or running to include AndroidX Media3 ExoPlayer instead.

```sh
PLASMA_MEDIA3=1 plasma run android examples/tour emulator-5580
```

Tour's intro plays a bundled MP4. Open Video to try a remote MP4, pause it, then resume it. Both players use the [same Blood view and commands](../examples/tour/src/video.blood). The view name `ExpoVideo` is shared with the Expo host. On Plasma, a native Android player draws onto a `TextureView`. Playback pauses in the background and a manually paused clip stays paused when you return.

This build includes progressive playback. HLS and DASH modules are not bundled. The first build downloads [pinned dependencies](android/media3.sha256) and verifies their SHA-256 checksums. Omit the flag to build without them. The iOS and Expo hosts are unchanged.

To check local playback and the missing-file retry event without a network stream, run `PLASMA_MEDIA3=1 standalone/android/tests/render/run.sh emulator-5580`.

## App permissions and version

New projects start with an empty `plasma.json`. This excludes Tour media and fonts, keeps Android internet and network status access, and disables six sensitive module groups. Existing projects without this file still use the Tour configuration. Add `{}` beside `plasma.name` to start with the minimal profile. Python 3 reads the file during the build.

For example, the [voice app](voice/plasma.json) needs the microphone. A versioned build can use the following settings.

```json
{
  "version": "1.0.0",
  "build": 1,
  "permissions": {
    "microphone": "Record a memo when you tap Record."
  }
}
```

Use a short purpose for each of `camera`, `microphone`, `biometrics`, `location`, `motion` and `notifications` that the app uses. Rebuild after changes. The host returns 403 for calls to disabled modules except for `notifications.cancel` and `notifications.cancelAll`. When removing notification support, call `cancelAll` on the first launch after upgrading to clear pending Plasma reminders. This does not request permission. Disabling notifications alone leaves previous reminders in place until the app cancels them. Enabling a module still requires user consent where the operating system asks for it. This profile controls declarations and dispatch. The native code is still linked.

Check the profile generator with `python3 standalone/tests/packaging.py`. Run `standalone/plasma run ios standalone/tests/permissions` or the Android equivalent. The fixture should show “Blocked 6 of 6” without prompting.

To check cold launch and saved state, use Maestro on a dedicated simulator or emulator. Set `platform` to `ios` or `android` and `device` to its ID. This test clears the fixture’s data before starting. Run it in Bash from the repository root.

```bash
(
  set -e
  BLOOD_APP="$PWD/standalone/tests/permissions"
  source standalone/identity.sh
  standalone/plasma run "$platform" "$BLOOD_APP" "$device"
  maestro --device "$device" test -e APP_ID="$ios_id" -e SCHEME="$scheme" "$BLOOD_APP/restore.yaml"
)
```

Both platforms use the same ID for this fixture. The flow saves a value, stops the app and opens its URL. It checks the saved value, the URL and all six module refusals.

These are development shells. See the [release checklist](../docs/PLASMA-READINESS.md). Run only trusted examples. The launcher expects a src/package.blood named app with a default State, Msg, draw and on, as in Counter. It does not generate arbitrary native projects or provision app store builds.

Try the [voice note example](voice/README.md) to record and play a temporary audio clip with native APIs.

Try the [locked note example](unlock/README.md) to check biometric availability and request a local match.

## Record a regression

Use a simulator or emulator and a development app with a default State. The recorder runs a separate copy of the app. Normal Plasma builds omit this instrumentation. No edits to the app or npm manifest are needed.

From the repo root, set `DEVICE` to the simulator UUID from `xcrun simctl list devices booted`. For Android, use `PLATFORM=android` and the emulator serial from `adb devices`. The last argument to record identifies the device. The argument before it names the text view to check.

```sh
PLATFORM=ios
DEVICE="$IOS_UDID"
APP=examples/counter
plasma record "$PLATFORM" "$APP" screen/count "$DEVICE"
```

Tap More twice, then Less. Leave the app open. The next command reads the recording and checks that the counter shows 1. Replay runs on your computer with Node and Blood.

```sh
plasma trace "$PLATFORM" "$APP" "$DEVICE" |
  node packages/blood-native/bin/blood-native.mjs replay - --project "$APP" \
    --expect-text 1 --minimize --out "$APP/src/count_tests.blood"
```

Always supply the expected text. The trace leaves it blank. A mismatch exits 1 and writes the failing test. Fix the app and run `node packages/blood-native/bin/blood-native.mjs test --project "$APP"`. Pick a new output path for another recording.

The recorder saves up to 64 supported actions in `plasma-debug-trace.json` inside the recorder app's BloodFiles folder. A new launch replaces the previous trace. Each project directory has a separate recorder app ID. Uninstall the Recorder app to clear its data. Check paths for sensitive IDs before sharing. Use deterministic fixtures for external data. Typed text, arbitrary drags, camera frames and network responses are outside the trace. See [supported interactions](../docs/RECORDER.md).

## More native modules

* [SQLite batches](tests/sqlite/README.md) commit related changes together and roll back on failure.
* [Image transforms](tests/imageops/README.md) crop, resize, flip and rotate a photo selected with the system picker.
* [Drafts and links](tests/compose/README.md) open mail, SMS, calendar and HTTPS handlers. People decide whether to send or save. The same guide covers plain text printing with system confirmation.
* [UUIDs and digests](tests/crypto/README.md) use system libraries on each platform.

## Verify

```sh
standalone/tests/create.sh
standalone/voice/test.sh
standalone/unlock/test.sh
standalone/ios/tests/run.sh
standalone/android/tests/services.sh emulator-5580
standalone/android/tests/render/run.sh emulator-5580
standalone/android/tests/device/run.sh emulator-5580
standalone/ios/tests/device/run.sh
standalone/tests/pickers/run.sh
standalone/tests/compose/run.sh emulator-5580
standalone/tests/imageops/run.sh emulator-5580 "$IOS_UDID"
python3 standalone/android/tests/tour.py emulator-5580
```

The Android UI test requires Tour installed on an unlocked emulator at default font size with all menu items visible. It drives the foreground app, resets the example badge, and saves captures in .build/android/screens. It skips the camera to leave permission decisions to the tester. The service tests use their own package and remove it after testing.

## Boundaries

[Tour coverage](../docs/STANDALONE-COVERAGE.md) lists the gaps. The iOS host uses Swift and UIKit. The Android host uses Java, JNI and Android Views. Blood computes view frames. Native controls measure text and handle scrolling. The Liquid replacement runs a Blood wave simulation. The camera preview requires device testing. Android QR decoding passed a generated image test. A live lens and a physical QR code still need testing. Neither target implements all Expo services.

[The iOS guide](ios/README.md) describes the call protocol. Both hosts support sqlite.execute and sqlite.batch with positional bindings. On Android use one SELECT, INSERT, UPDATE, DELETE, REPLACE, CREATE, DROP or ALTER per call. Comments, explicit transaction statements, PRAGMA, CTEs and database attachments are unsupported. Device storage is local to each app.

Both hosts accept `speech.speak` with one string and `speech.stop` with no arguments. Success means the system queued the text. On Android, the first request starts TextToSpeech and waits up to ten seconds for initialization. Missing engines, rejected utterances and requests stopped during startup return 503. Empty text or text beyond the system length limit returns 400. The Android service tests use an injected voice so they run silently.

## Rebuild on save

Run `standalone/plasma watch ios examples/counter` or `standalone/plasma watch android examples/counter emulator-5580`. Change "More" in the button label and save. Watch runs the ordinary native build and relaunches the app. In-memory state resets. Use the playground below for edits that keep compatible state.

Watch follows files in the app's src folder, plasma.json and plasma.name. It batches quick saves and waits for the current build to finish. If compilation fails, fix the error and save again. Stop with Ctrl+C.

## Try a change

From the checkout, run `npm ci` once. With Blood 0.0.28 and the WebAssembly build tools on your path, run `standalone/plasma playground`. Open the printed loopback address. Click More in the counter, change the button label in the editor and press Command+Enter or Ctrl+Enter. The web preview reloads the compiled program and keeps compatible state. Download the last submitted source before stopping the server.

The playground uses a temporary copy of Counter. It runs your local Blood compiler with your permissions. Only run trusted code. The browser uses the web host. To see native views, put your saved main.blood in a Plasma project's src directory and build that project.

## Inspect a Plasma build

Start the installed Tour on a simulator with profiling enabled. Replace UDID with the simulator identifier.

```sh
SIMCTL_CHILD_PLASMA_PROFILE=1 xcrun simctl launch --console --terminate-running-process UDID dev.bloodnative.tour.standalone
```

On an Android emulator, set the log level before opening Tour. Restore the old level and restart Tour when finished.

```sh
old=$(adb shell getprop log.tag.Plasma)
adb shell setprop log.tag.Plasma DEBUG
adb shell am start -S -n dev.bloodnative.tour/.MainActivity
adb logcat -s Plasma:D
adb shell "setprop log.tag.Plasma '$old'"
adb shell am start -S -n dev.bloodnative.tour/.MainActivity
```

Start a Gallery transition or run the Benchmarks grid. A render starts a one-second sample. The host logs commit count, mean renderer time in milliseconds and display callbacks that saw at least one fresh commit per second (`updatedFPS`). Several commits can land on one tick. This excludes independent native drawing and does not measure GPU presentation. iOS reports resident memory and Android reports proportional set size, both in KiB. Compare memory within the same platform. Sampling adds work, so disable it for timing runs.
