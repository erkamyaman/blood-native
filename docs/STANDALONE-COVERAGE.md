# Blood Native Plasma and Expo feature coverage

Blood Native Plasma builds the [Tour app](../examples/tour/src) for an Apple silicon iPhone simulator. Blood runs the app and sends operations to a Swift host. UIKit draws the views. The [Blood layout engine](../standalone/layout/README.md) computes frames for both hosts. The host recognizes a few module names such as `ExpoCamera` so the same Blood code can run in both apps. It does not load arbitrary Expo packages.

The [Android host](../standalone/android/src/dev/bloodnative/tour) runs on an arm64 emulator. [Build and test both hosts](../standalone/README.md). Keep using Expo for projects that need its plugins, development client or build services.

## Layout checks

The iOS simulator and Android emulator each matched 3,523 reference layouts in the [comparison suite](../standalone/layout/tests/parity.cpp). That includes 1,728 single lines, 1,728 wrapped layouts and 67 nested trees. These include fixed and percentage maximum widths and a minimum width larger than the parent. The suite compares coordinates before pixel rounding. It downloads Yoga for the test executable only.

A [separate regression](../standalone/layout/tests/native.c) covers conflicting bounds. In a 200-point root, a row with a minimum width of 200, a maximum of 100 and 10 points of padding on each side keeps the 200-point minimum in Plasma. Yoga 3.2.1 reports a 100-point row in this case. Both give its 50% child a width of 90. Avoid conflicting bounds when switching hosts.

The Tour checks also cover the centered iOS logo overlay and the gap below the Android blood type buttons. The iOS simulator ran 20 screens. The Android emulator ran 19 and skipped the camera permission prompt. Physical camera, microphone and haptic behavior still need device testing.

The [Lab pages](../examples/tour/README.md#lab) cover editing a label, reducing a failed cart interaction, switching between recorded workloads and controlling the motion gallery.

[Run the layout tests](../standalone/layout/README.md#checks) · [Run Tour](../standalone/README.md#try-tour)

## Tour dependencies

The baseline is [Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/). The installed Expo Tour workspace used for comparison resolved `expo@58.1.5` and `react-native@0.88.2`. The versions below also match the [lockfile](../package-lock.json). Compare [Tour's dependencies](../examples/tour/package.json) and [services](../examples/tour/index.js) with [Modules.swift](../standalone/ios/Modules.swift) and [Renderer.swift](../standalone/ios/Renderer.swift). “Wired” means an implementation exists for the listed operation only. The last column gives a check to run.

| Expo target | Standalone iOS | Standalone Android | Check |
| --- | --- | --- | --- |
| `expo-camera` 58.0.15 | Wired via [AVFoundation](https://developer.apple.com/documentation/avfoundation/capture-setup) for permission, preview, lens choice and QR scanning. No photo or movie capture API. | Camera2 preview, lens switching and ZXing QR decoding. | On a phone, deny access, open Settings, allow, switch lenses and scan once. Leave and confirm capture stops. |
| `expo-haptics` 58.0.8 | Wired via [UIKit](https://developer.apple.com/documentation/uikit/uifeedbackgenerator) selection, impact and notification generators | [View haptic feedback](https://developer.android.com/develop/ui/views/haptics/haptics-apis) | Feel each effect on hardware. A simulator reply only verifies dispatch. |
| `expo-video` 58.0.14 | Wired via AVPlayer for first frame, play, pause and loop | MediaPlayer and TextureView | Check the intro handoff, leave the video page and reopen it. |
| `expo-asset` 58.0.21 and `expo-font` 58.0.12 | Bundled clips and Anton via [Info.plist](../standalone/ios/Info.plist). No runtime asset installer. | Resources and bundled fonts | Start offline and check both the title and the film. |
| `@expo/ui` 58.2.1 | Tour uses its Blood fallback controls. The host returns false for the Expo UI availability check. | Android Views | Choose a blood type and reset the form. |
| `expo-file-system` 58.0.18 | [Native storage](../standalone/ios/Storage.swift) uses UserDefaults and sandboxed text files. The [Expo host](../packages/blood-native/src/services.ts) has its own storage format. | App files and preferences | Write, restart, read and remove. Test a rejected path. |
| Screens 4.31.0 and safe area context 5.11.1 | UIKit host handles Tour navigation and insets | WindowInsets and Android back handling | Open a sheet, dismiss it and rotate. |
| React Native SVG 15.16.0 and WebView 14.0.1 | [Tour SVG subset](../standalone/ios/VectorView.swift) and a [native liquid effect](../standalone/ios/LiquidView.swift). No browser or general SVG engine. | Canvas and native Blood wave simulation | Enable Reduce Motion for the logo. Drag across Liquid. |
| React Native accessibility props | Label and hint only | Label, hint, role, state, value, actions and `accessible` through [AccessibilityNodeInfo](../standalone/android/src/dev/bloodnative/tour/Accessibility.java) | On a phone with TalkBack, read a tab and a checkbox, press a button and choose an action. |
| Other Tour services | Wired for links, foreground/background events, timer subscriptions, text sharing, alerts, clipboard copy/read and screen reader announcements | Intents, lifecycle callbacks, system dialogs and accessibility APIs | Cancel a subscription, reopen by URL and dismiss sharing. |

## Additional bindings

[Storage.swift](../standalone/ios/Storage.swift) registers `storage.set/get/load/remove`, `secure.set/get/remove`, `files.write/read/remove/list` and `clipboard.copy/read`. Use `secure` for Keychain values and `files` for plain text under a single filename. Test deletion and a missing key before relying on either. On Android, [Services.java](../standalone/android/src/dev/bloodnative/tour/Services.java) implements `secure.set/get/remove` with AES-GCM, an Android Keystore key and encrypted values in private SharedPreferences.

[Services.swift](../standalone/ios/Services.swift) adds these calls when [the app starts](../standalone/ios/App.swift).

| Calls | Standalone iOS | Standalone Android | Check |
| --- | --- | --- | --- |
| `http.fetch`, `network.state` | URLSession text requests and one NWPathMonitor result | HTTP client and ConnectivityManager. Redirects drop caller headers across origins and reject HTTPS downgrades and cross-origin body replays. | Check 2xx, 404, invalid URL, cancellation and offline state. |
| `device.info`, `battery.state`, `locale.current`, `accessibility.state` | System, power, locale and accessibility snapshots | Build, BatteryManager, resources and AccessibilityManager | Change language or Reduce Motion, then call again. Handle unavailable battery data. |
| `sensors.acceleration` | One Core Motion sample with a timeout | SensorManager | Test missing hardware, cancellation and a sample on a real phone. |

To add a method, use `Modules.register` for a single reply or `registerCancellable` for work with a stop function. Pair the name and argument list with the Blood call and cover its reply in [the module tests](../standalone/ios/tests/main.swift).

Both targets include SQLite, app metadata, screen metrics, brightness reads, keep-awake controls and speech synthesis. See the [module guide](../standalone/ios/README.md) for bindings and limits.

## Expo source inventory

[Package inventory](expo-packages.csv) records the package manifests and unique literal function names in Swift and Kotlin in the pinned Expo checkout. Regenerate it using `python3 standalone/inventory.py /path/to/expo`. This is a source index, not a count of supported APIs. It omits indirect registrations, properties, events, JavaScript wrappers and hosted services.

[Android device services](../standalone/android/tests/device/README.md) and [iOS device services](../standalone/ios/tests/device/README.md) include foreground location, sensor samples and local reminders. [System pickers](../standalone/tests/pickers/README.md) handle existing images and documents. Actual permission prompts, selection, motion, location and notification delivery need device checks.

The [voice note example](../standalone/voice/README.md) uses AVFoundation and Android MediaRecorder and MediaPlayer for a single temporary clip. It checks permission on demand and stops audio in the background.

The [locked note example](../standalone/unlock/README.md) checks local biometric availability and requests a match. It supports cancellation and background handling. Android 9 reports unavailable. The [Expo local authentication API](https://docs.expo.dev/versions/latest/sdk/local-authentication/) also exposes separate enrollment, hardware, security level and modality queries that this host does not implement.

[SQLite batches](../standalone/tests/sqlite/README.md) add atomic groups of statements. [Image transforms](../standalone/tests/imageops/README.md) operate on files copied by the system picker. [Composers](../standalone/tests/compose/README.md) open mail, SMS and calendar drafts or HTTPS links. A successful handoff only confirms presentation. The same module opens a plain text print panel. [UUIDs and text digests](../standalone/tests/crypto/README.md) use platform APIs.

The [home screen widget](../standalone/README.md#home-screen-widget) shows a shared title and value on Android and iOS. The app can update or clear the snapshot.

[Nearby](../standalone/nearby/README.md) adds foreground Bluetooth LE discovery and characteristic reads plus NFC text reads and writes. The device build compiles. Radio operations need physical device checks.

## Beyond Tour

These are **gaps** for standalone apps. The [SDK reference](https://docs.expo.dev/versions/v58.0.0/) groups APIs differently from the installed package list. This table groups related work by what an app needs. It excludes legacy aliases and third-party React Native packages.

| Capability to add | iOS starting point | Android starting point |
| --- | --- | --- |
| SQLite streaming, backup and additional crypto APIs | SQLite backup APIs and CryptoKit | SQLite and platform crypto |
| Background audio, multitrack recording, media library management, thumbnails | AVFoundation, PhotosUI, document picker, Core Image | Media3, MediaRecorder, system pickers, MediaStore |
| Background location, maps, continuous motion, pedometer, hinge | Core Location, MapKit, Core Motion. No iPhone hinge input. | LocationManager, map provider, SensorManager, Jetpack WindowManager |
| Push notifications, background tasks, interactive widgets, app intents | UserNotifications, APNs, BackgroundTasks, WidgetKit, App Intents | NotificationManager, push provider, WorkManager, App Widgets, intents |
| Account sign-in, detailed biometric capability queries, integrity, age range, tracking permission | AuthenticationServices, LocalAuthentication, App Attest and applicable platform APIs | Credential Manager, BiometricPrompt, Play Integrity and applicable platform APIs |
| Contacts, calendar queries, PDF printing, browser sessions, store review | Contacts, EventKit, MessageUI, UIKit, SafariServices, StoreKit | Providers, intents, PrintManager, Custom Tabs, Play In-App Review |
| App metadata, cellular carrier, brightness, orientation, screen capture, keep awake | Bundle, Core Telephony and scene APIs | PackageManager, telephony and window APIs |
| Router, additional UI controls, image effects, gradients, GL, system bars and splash customization | UIKit, Core Animation and Metal | Android Views, drawables, graphics and window APIs |

Test success, unavailable hardware, denied permission where relevant, cancellation and returning to the screen. Keep application decisions in Blood. Unsupported calls with a reply token currently return 404.

## Development and release services

[Expo development builds](https://docs.expo.dev/develop/development-builds/introduction/) and [Expo Services](https://docs.expo.dev/eas/) cover more than the runtime. An iOS binding alone does not replace them.

| Workflow | Standalone status and next check |
| --- | --- |
| Expo Go, Dev Client, Dev Menu, Metro and CLI | Local rebuild and install with [run.sh](../standalone/ios/run.sh). No QR client or state-preserving reload. Change a label and rebuild. |
| Build properties, native project generation, Workflows, Build and Simulators | Plasma builds a simulator app, an unprovisioned iPhone app and a debug Android APK. Signing for distribution, store builds and CI remain open. |
| Submit and Metadata | No store upload workflow here. Validate a signed archive before adding distribution. |
| Updates, manifests and fingerprints | [Bulletin](../standalone/updates/README.md) previews and rolls back text updates. Rebuild the binary when Blood changes. [Expo Update](https://docs.expo.dev/eas-update/how-it-works/) swaps compatible update assets. This host links the compiled Blood library into the executable. |
| Hosting, Server, Observe and Insights | No standalone deployment or production telemetry integration. Decide which services the app needs separately. |

## Recheck

From the repository root, with the Expo workspace installed, check which packages Tour actually resolves.

```sh
(cd examples/tour && node -e 'for (const name of Object.keys(require("./package.json").dependencies)) console.log(name, require(name + "/package.json").version)')
```

With Blood 0.0.28, Xcode and a booted Apple silicon iPhone simulator, run the standalone app and the module checks separately.

```sh
bash standalone/ios/run.sh booted
bash standalone/ios/tests/modules.sh booted
bash standalone/ios/tests/render/run.sh booted
```

The [renderer checks](../standalone/ios/tests/render/main.swift) use simulated input across the 20 demo pages and need the libraries built by `run.sh`. The [module checks](../standalone/ios/tests/main.swift) use a test engine and exercise callbacks. Camera permission fixtures and a missing simulator camera cannot verify live capture or QR recognition.
