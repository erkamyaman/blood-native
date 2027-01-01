<h1 align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="assets/logo-drip-dark.svg#still">
    <source media="(prefers-reduced-motion: reduce)" srcset="assets/logo-drip.svg#still">
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-drip-dark.svg">
    <img src="assets/logo-drip.svg" width="460" alt="Blood Native">
  </picture>
</h1>

<p align="center"><b>Write iOS and Android apps in Blood. Run with Plasma or Expo.</b></p>

<p align="center"><a href="https://github.com/erkamyaman/blood-native-studio"><b>Blood Native Studio</b></a> · Edit Plasma apps in Blood. <a href="https://blood-native.org/guide/studio/">Downloads and setup →</a></p>

<p align="center">
<a href="https://www.npmjs.com/package/blood-native"><img src="assets/badges/npm.svg" alt="Version on npm"></a>
<a href="#license"><img src="assets/badges/license.svg" alt="MIT license"></a>
<a href="https://blood-lang.org"><img src="assets/badges/blood.svg" alt="Blood 0.0.30"></a>
<a href="https://docs.expo.dev"><img src="assets/badges/expo.svg" alt="Expo SDK 58"></a>
<a href="#where-it-runs"><img src="assets/badges/platforms.svg" alt="iOS 17 and later, Android 9 and later"></a>
<a href="#limits"><img src="assets/badges/status.svg" alt="Early alpha"></a>
</p>

Write your screens, gestures, app logic and tests in [Blood](https://blood-lang.org), a compiled language by [Anomaly](https://github.com/anomalyco/blood). The same [Tour app](examples/tour) runs two ways.

- **[Blood Native Plasma](#try-plasma)** builds from source without React Native, Expo, JavaScript or Yoga. Blood computes the layout. Swift and Java hosts draw UIKit and Android views. Plasma is experimental. [Check native API coverage](docs/STANDALONE-COVERAGE.md).
- **[Expo](#start-with-expo)** is the default for new projects. It gives you Expo Go, hot reload and Expo packages. React Native’s Fabric renderer draws the views.

[Try the browser editor](#edit-blood-in-the-browser) · [Explore Tour Lab](#tour-lab) · [Turn taps into a regression test](#debug-a-screen)

[Coralogix’s ng-native](https://github.com/coralogix/ng-native) showed how Angular could render native views through React Native’s Fabric renderer. That example inspired Blood Native’s approach to rendering.

> Blood Native is an independent project and is not affiliated with Anomaly, Expo, Coralogix or Meta.

**[Watch Blood Native on a real iPhone 🩸](https://github.com/erkamyaman/blood-native/discussions/136)** (1 min 55 sec). I ran [Tour](examples/tour) in Expo Go, tried the native controls, dragged the liquid around and opened the camera to show the repo.

<table>
<tr>
<td width="33%" valign="top">
<picture>
<source media="(prefers-color-scheme: dark)" srcset="docs/assets/tour-springs-dark.png">
<img src="docs/assets/tour-springs.png" width="250" alt="A page called Springs on an iPhone: a red ball, the curve of its jump as a line of dots, four kinds of spring and a Jump button">
</picture><br>
<b>Springs</b><br>
Motion is plain Blood. The physics runs in your compiled code, frame by frame.<br>
<a href="examples/tour/src/springs.blood">See the code</a>
</td>
<td width="33%" valign="top">
<picture>
<source media="(prefers-color-scheme: dark)" srcset="docs/assets/tour-lists-dark.png">
<img src="docs/assets/tour-lists.png" width="250" alt="A page called Lists on an iPhone, at row 5000 of 10,000, with a red bar in each row">
</picture><br>
<b>Lists</b><br>
10,000 rows. Only the ones on screen exist, and row 5000 is one tap away.<br>
<a href="examples/tour/src/lists.blood">See the code</a>
</td>
<td width="33%" valign="top">
<picture>
<source media="(prefers-color-scheme: dark)" srcset="docs/assets/tour-sheets-dark.png">
<img src="docs/assets/tour-sheets.png" width="250" alt="A sheet over a page called Sheets on an iPhone, with the greeting Hello, Ada, a text field, two switches and a button">
</picture><br>
<b>Native parts</b><br>
The sheet, the text field, the switches and the alert are the phone's own.<br>
<a href="examples/tour/src/sheets.blood">See the code</a>
</td>
</tr>
</table>

<p align="center"><sub>Three pages of <a href="examples/tour">Tour</a>, the example that shows one feature per page, on an iPhone simulator.</sub></p>

### Orbit Relay on Apple Watch and iPhone

<a href="docs/assets/orbit-relay.mp4"><img src="docs/assets/orbit-relay.jpg" width="360" alt="Play Orbit Relay showing Saturn on an iPhone and Apple Watch"></a>

[Watch the video (13.5 seconds)](docs/assets/orbit-relay.mp4) · [Build the example](examples/orbit-relay)

Choose a planet on either screen and the other follows. Blood shades the planets in both apps. This standalone SwiftUI example uses a local connection between two simulators. Hardware sync is untested.

[Start](#start) · [An app](#an-app) · [Hot reload](#hot-reload) · [What you get](#what-you-get) · [Where it runs](#where-it-runs) · [Speed](#speed) · [How it works](#how-it-works) · [Limits](#limits) · [Guide](docs/GUIDE.md)

## Start

[See native iOS and Android screenshots](https://blood-native.org/examples/) and follow the [Plasma setup guide](https://blood-native.org/guide/plasma/) to run Tour and Counter.

### Edit Blood in the browser

Install Node 22.18, 24.3 or newer, Blood 0.0.30 and the [WebAssembly build tools](#start-with-expo). Clone this repository and run these commands from its root.

```sh
npm ci
standalone/plasma playground
```

Open the local address printed in the terminal. Click **More** once, change the button label to **Again** in the editor and press **Run changes**. The preview should still show 1. The editor compiles a temporary copy of Counter on your computer. Only run trusted code and [download your edits](standalone/README.md#try-a-change) before stopping the server.

### Start with Expo

You need [Node](https://nodejs.org) 22.18, 24.3 or newer, [Blood](https://blood-lang.org) 0.0.30, and a clang that can write WebAssembly (`brew install llvm lld` on a Mac, `sudo apt-get install clang lld` on Ubuntu, or the NDK from Android Studio).

```sh
npx blood-native doctor
npx blood-native new my-app
cd my-app
npx expo start
```

These commands use the npm release. Each version of Blood Native pins its own [Blood compiler](docs/GUIDE.md#the-version-of-blood). The source in this repository uses 0.0.30. The older npm package `blood-native@0.2.2` targets 0.0.23 and lacks the Updates recipe and two methods used by [Tour](examples/tour/README.md).

To try the current source, run these commands from the repository root. The local CLI packs this checkout into the new app’s `vendor` folder.

```sh
npm ci
node packages/blood-native/bin/blood-native.mjs new ../my-source-app
cd ../my-source-app
npx expo start
```

`doctor` checks your tools and says what is missing. `new` writes the app and installs its packages. Then scan the QR code with Expo Go, or press `i` or `a` for a simulator. The app is `src/main.blood`.

To build your own copy of the app instead of using Expo Go, you also need Xcode or Android Studio: `npx expo run:ios` or `npx expo run:android`.

### On Windows

It works in PowerShell on 64-bit Windows 11, for the browser and for Android. iOS builds need a Mac. You need:

- Blood 0.0.30, from [its installer for Windows](https://github.com/anomalyco/blood/blob/v0.0.30/docs/windows-bootstrap.md#install-it). There, Blood doesn't download another version by itself.
- The NDK from Android Studio. Its clang compiles the app for the browser and for Android.
- For `npx blood-native test`: [LLVM](https://github.com/llvm/llvm-project/releases), and the Visual Studio Build Tools with the C++ desktop workload and a Windows SDK. The clang of LLVM-MinGW can't link the tests. If you have both, put `C:\Program Files\LLVM\bin` first in `PATH`. LLVM can also compile the app for the browser, without the NDK.
- For `npx expo run:android`: a JDK. The build can fail because Windows limits a path to 260 characters. [Expo's guide](https://docs.expo.dev/troubleshooting/windows-long-paths/) says how to fix it.

[Guide](docs/GUIDE.md) · [For coding agents](template/AGENTS.md) · [Architecture](docs/ARCHITECTURE.md)

### Try Plasma

Clone this repository and install Blood 0.0.30. Boot one arm64 iPhone simulator or Android emulator. Replace `emulator-5580` with the serial shown by `adb devices`. From the repository root, run the pair of commands for your platform.

| Target | Check the tools | Build and open Tour |
| --- | --- | --- |
| iPhone simulator | `standalone/plasma doctor ios` | `standalone/plasma run ios` |
| Android emulator | `standalone/plasma doctor android` | `standalone/plasma run android examples/tour emulator-5580` |

To try Android video playback with Media3 ExoPlayer, run `PLASMA_MEDIA3=1 standalone/plasma run android examples/tour emulator-5580` and open **Video**. The default build uses Android’s MediaPlayer.

[Setup and device selection](standalone/README.md#try-tour) · [Create your own app](standalone/README.md#create-an-app) · [Profile a Plasma build](standalone/README.md#inspect-a-plasma-build)

### Try the desktop preview

Run the same [counter](examples/counter) on macOS, Windows or Linux with `python standalone/desktop/build.py examples/counter`. The [desktop guide](standalone/desktop/README.md) covers Tk, native GTK 4 on Wayland, packaging, supported controls and a form example. On Linux, run `/usr/bin/python3 standalone/desktop/build.py examples/counter --backend wayland` to select Wayland explicitly.

### Try nearby devices and content updates

- [Nearby](standalone/nearby/README.md) scans for a Bluetooth LE service, reads a characteristic and reads NFC text. Plasma also supports writing NDEF text with an explicit app action. Physical radio testing is still pending.
- [Bulletin](standalone/updates/README.md) previews text updates, saves approved changes and supports rollback. Start with the offline sample, then point it at your own HTTPS feed.

### Put a counter on the home screen

Run `standalone/plasma run ios standalone/widget` or `standalone/plasma run android standalone/widget emulator-5580`. Tap **Add one**, then add **widgetcounter** from the phone’s widget gallery. Tap the widget to reopen the app.

In your own Plasma app, set `"widget": true` in `plasma.json`. Call `cmds.widget("Today", "2")` from your Blood message handler to publish a value and `cmds.clear_widget()` to remove it. [Example and signing instructions](standalone/README.md#home-screen-widget)

### Build a smaller Plasma app

Start with the built-in controls and add native features as you need them. Run these commands from the repository root.

```sh
standalone/plasma create --minimal firstapp
standalone/plasma kits firstapp
standalone/plasma build --compact android firstapp
standalone/plasma size .build/android/Tour.apk
```

For the iPhone simulator, use `standalone/plasma build --compact ios-sim firstapp` and inspect `.build/standalone/Tour.app`. For a browser preview, run `standalone/plasma preview firstapp`.

The minimal starter sets `"kits": []` in `plasma.json`. Add `"kits": ["services"]` for networking and storage. Projects that omit `kits` keep all 12 kits. See [kit selection and size budgets](standalone/README.md#start-with-just-the-essentials).

Moving an Expo project? Run `standalone/plasma expo examples/tour` or point it at your app directory. The [dependency report](standalone/README.md#check-an-expo-project) suggests native kits and flags packages to review.

#### Counter build sizes

We built the [same counter](standalone/tests/compact/src/main.blood) three ways with Blood 0.0.29 on arm64. All sizes are in bytes.

| Artifact | Standard, all kits | Compact, all kits | Compact, no kits |
| --- | ---: | ---: | ---: |
| Android APK | 623,376 | 283,408 | 213,706 |
| Android unpacked files | 1,221,534 | 501,622 | 364,250 |
| iOS simulator app | 2,650,073 | 804,105 | 538,361 |
| Unsigned iPhone app | 2,692,014 | 833,462 | 568,206 |

Run `standalone/tests/compact/run.sh android`, then repeat with `ios-sim` and `ios` to reproduce the comparison. Android uses the default player. iOS measures the files inside the app bundle. Store downloads and installed sizes will differ.

### Switchblade on mobile and desktop

**On your phone**, try the [Switchblade Plasma example](examples/switchblade). Type `bnd` to find Blood Native docs, or enter `15% of 240` and tap **Copy result**. It uses the search matcher and calculator from [Anomaly’s Switchblade](https://github.com/anomalyco/switchblade) with native iOS and Android controls. The example supports HTTPS command packs and runs without Expo or JavaScript.

```sh
standalone/plasma run ios examples/switchblade
standalone/plasma run android examples/switchblade emulator-5580
```

**On your Mac**, install the [Blood Native command pack](integrations/switchblade) in Switchblade. Search for **Blood Native** to launch your app, record taps or run tests. Try **Find UI bugs** on the [Inbox example](packages/blood-native/tests/verify-navigation) to see how two taps turn into a failing regression test.

### Tour Lab

Tap **Explore demos** and scroll to **Lab**. Start with **Repro**. Add an item, tap **Coupon** twice, then tap **Remove**. The cart is empty, but the total is −5. **Minimize failure** drops the extra tap. **Try fix** replays the three remaining taps and shows a total of 0. **Share test** exports a failing Blood test for the original cart.

<p align="center">
  <img src="docs/assets/plasma-repro.png" width="30%" alt="Repro shows the empty cart at minus five and the three taps that caused it.">
  <img src="docs/assets/plasma-gallery.png" width="30%" alt="Gallery shows Bloom with five shapes to choose from.">
  <img src="docs/assets/plasma-grid.png" width="30%" alt="The live repaint test reports elapsed time for 32 updates of 400 cells.">
</p>
<p align="center"><sub>Plasma on the Android API 36 emulator. Repro, Gallery and Benchmarks.</sub></p>

- **Gallery** lets you drag sideways to morph the artwork. Drag up to open its details, then grab it mid-transition to reverse direction.
- **Playground** lets you edit a native label and share the Blood code for its size, weight and color.
- **Benchmarks → Run locally** recolors 100 or 400 cells 32 times. The timer includes scheduling. The [recorded comparisons](examples/tour/README.md#lab) come from a separate iPhone simulator run.

## An app

```blood
namespace app

@derive(Eq, std.Json)
pub struct State { taps: u64 = 0 }

@derive(Eq)
pub enum Msg { Tap }

const BUTTON: native.Style = native.Style {
    padding: 16.0, radius: 14.0, press_scale: 0.97
    background: native.rgb(0xC4122F), color: native.WHITE
}

pub fn on(mut s: State, move msg: Msg, mut cmds: native.Cmds<Msg>) {
    match move msg {
        .Tap => {
            s.taps += 1
            cmds.haptic(.Success)
        }
    }
}

pub fn draw(s: State, mut v: native.View<Msg>) {
    let size = v.spring("size", 90.0 + s.taps.to_f32() * 10.0, native.BOUNCY)
    v.col("page", native.Style { flex: 1.0, justify: .Center, padding: 24.0, gap: 16.0 }) { v =>
        v.text("count", "${s.taps}", native.Style { font_size: size, weight: .Bold })
        v.text("label", "taps", native.Style { font_size: 20.0 })
        v.button("tap", "Tap me", .Tap, BUTTON)
    }
}
```

`State` is what the app remembers, `Msg` is what can happen, `on` changes the state and `draw` describes the screen. There are no hooks, no JSX and no JavaScript to write. Text without a color is black, or white in dark mode.

Its test runs on your computer, without a phone:

```blood
test "a tap counts" {
    let t = native.Test.open<State, Msg>(State {}, draw, on)
    t.tap("page/tap")
    assert t.text("page/count") == "1"
    assert t.called("haptics", "play") == "[\"success\"]"
}
```

## One animation on the phone and in a film

[Blood Native Motion](packages/blood-native-motion/README.md) is an experimental package. In Phase, drag to turn a ring into a helix, bloom or globe. [Bloodshot](https://github.com/anomalyco/bloodshot) can render the same Blood timeline to an MP4. The demo can play that export alongside its live controls.

![Phase on an iPhone simulator and the matching Bloodshot film at the same moment](docs/assets/phase-live-film.jpg)

## Debug a screen

On an iOS simulator or Android emulator, [record a Plasma app](standalone/README.md#record-a-regression) without editing its source. Pick the text view you want to check, reproduce the bug and export the taps as a Blood test.

Call [`v.record_interactions()`](docs/RECORDER.md) in your development build to capture supported actions. Try the [tap meter](examples/automatic) to copy a trace. The recorder skips typed text and arbitrary drag coordinates.

In a test, rewind the trace and call [`t.travel`](docs/DEVTOOLS.md#inspect-a-recorded-interaction-in-blood) to inspect the app state at that step. Use [`v.recorded.test_source`](docs/DEVTOOLS.md#export-a-test-from-the-app) with the expected result to generate a regression test for CI.

Run `npx blood-native verify --structure` before building to catch duplicate keys and invalid children in navigation stacks and tabs.

[Find a bug with `blood-native verify`](docs/VERIFY.md). Describe what should stay true on screen. The command tries taps and waits, then saves a failing Blood test for the shortest path it finds.

[Run the replay playground](docs/REPLAY.md) to reproduce a stale reply, step back through the interaction and turn seven taps into a five-step failing Blood test. You can also inspect a saved trace from an MCP client.

- [Inspect renders and recover state after an edit](docs/DEVTOOLS.md)
- [Preview Blood upgrades on your app](docs/UPGRADE.md)
- [Browse the typed Expo recipes](docs/MODULES.md)
- [Prepare EAS preview and production builds](docs/EAS.md)
- [List the events of one day](examples/calendar) from the phone's calendar
- [Copy or share a row from a long-press menu](examples/menu), native on Android
- [Tune variable-height feeds and interrupt springs](docs/LISTS_AND_MOTION.md)

## Hot reload

<p align="center">
  <img src="docs/assets/hot-reload.gif" width="880" alt="A title and a color are changed in the code. The phone follows after each save and the count stays at 3.">
</p>

Expo keeps your app state when you save a `.blood` file. In Expo Go on an Android emulator that took 0.9 to 1.5 seconds from the save to the screen. If the code doesn't compile, the phone shows the file, the line and the message until it does.

For Plasma, run `standalone/plasma watch both examples/counter --keep-state` with an iOS simulator and an Android emulator running. [Watch](standalone/README.md#rebuild-on-save) rebuilds and relaunches on save. Each device restores its own JSON-compatible state and list positions within the same session. Use test data because snapshots stay in the app cache.

For a deployed Expo app, [Expo Updates](docs/MODULES.md#activate-an-expo-update) can check for a compatible update, download it and restart after confirmation. With the default `auto` engine, changed Blood code runs from the JavaScript bundle when its source hash differs from the native library. Build a new binary when you add or change a native dependency, update the native library or runtime, or ship Blood changes in native-only mode.

## What you get

This list covers the default Expo workflow. Check [Plasma feature coverage](docs/STANDALONE-COVERAGE.md) for the standalone hosts.

- **Native views.** Text, images, scroll views, long lists with rows of any height, fields, switches, pull to refresh and spinners. A step sends only what changed.
- **Native screens.** Stacks, headers, modals and sheets with the system's own back gesture. A screen is open because you draw it.
- **Native tabs.** The phone's own tab bar, with icons and badges. A tab is open because your state says so.
- **Layout and style as values.** Flexbox, gradients, shadows and dark mode. A misspelled style is a compile error.
- **Requests and timers that clean up.** They live as long as you draw them. A row that scrolls away stops its request.
- **Expo modules by name.** `v.call("power", "ExpoBattery", "getBatteryLevelAsync", "[]")`, without glue code. `v.call` asks once, `v.listen` hears every event.
- **Maps, video and web pages.** `v.native` draws the native view of another library by its name, with its props and events.
- **Links and leaving.** Your app gets the link that opened it, and hears when it goes away and comes back.
- **Motion in Blood.** Springs run in your compiled code, frame by frame, and follow "Reduce motion". A dragged view stays under the finger and leaves with its speed.
- **Tests without a phone.** Tap, type, answer a request, let time pass, and read the screen.
- **A browser preview.** `npm run web` opens the same app in a browser.

| Your question | Answer |
| --- | --- |
| Do I need to know React Native? | No. Its layout documentation helps, because the style names are nearly the same. |
| Can I use React components? | No. React never runs. Expo's native modules work. |
| Which apps should I read first? | [`counter`](examples/counter) is 34 lines and [`news`](examples/news) is 160. [`tour`](examples/tour) shows one feature per page in 626, and [`pint`](examples/pint) is a whole app in 501. |
| Can my coding agent write this? | Every new app has an [`AGENTS.md`](template/AGENTS.md) that explains Blood and this library. |
| Do I need a Mac? | For iOS builds, yes. |

## Where it runs

What was tried so far:

| | iOS | Android |
| --- | --- | --- |
| Expo Go | Simulator, iOS 27.2: a new app, Tour, Pint, hot reload | Emulator, Android 16: a new app, Tour, Pint, hot reload |
| Release build | Simulator, iOS 27.2: Tour, Pint and News as machine code | Emulator, Android 16: Tour, Pint, News and Counter as machine code |
| Plasma Tour | 20 screens on the iPhone 18 Pro simulator, iOS 27.2 | 19 screens on an arm64 API 36 emulator. The test skips the camera prompt. |
| Physical devices | [Tour in Expo Go](https://github.com/erkamyaman/blood-native/discussions/136). Plasma testing pending. | Plasma testing pending. |

On Linux, CI runs the GTK 4 Counter and Form under Weston with X11 disabled. The [desktop guide](standalone/desktop/README.md) lists runtime dependencies and the file operations that still need Tk.

On Windows 11, a new app was tried in Expo Go on an emulator with Android 17, with hot reload.

On Arch Linux (`x86_64`, Node 22.17 with `NODE_OPTIONS=--experimental-strip-types`), `doctor`, `npm test`, creating a new app, its own tests, `npx blood-native export`, and `npx expo run:android --variant release` (installed and opened on a physical device running Android 16, `arm64-v8a`) passed. `npx expo start` with hot reload was not run in that check.

On Ubuntu 26.04 (`x86_64`, Node 26.15, `clang` 21.1.8), `doctor`, `npm test`, `npm run check`, creating a new app, its own tests, `npx blood-native export`, `npm run web`, and starting Metro with `npx expo start` passed. `npx expo run:android` and hot reload on a device were not tried in that check.

In the Android release build of Pint, the compiled app with its logic, view tree, diff and springs is a library of 384 KB. The rest of the 30 MB is React Native, Expo and the JavaScript copy.

## Speed

The table below compares Blood Native’s Expo release build with React Native. To measure Plasma on your own device, open [Tour Lab](#tour-lab) and run the grid test. It measures a different workload.

<p align="center">
  <img src="docs/assets/benchmark.png" width="880" alt="Type one letter in a search of 50,000 names: 7 ms in Blood Native, 94 ms in React Native. Select a row: 2.1 and 16.7 ms. Swap two rows: 4.1 and 21.7 ms. Change every 10th row: 6.0 and 19.4 ms. Redraw 3,480 cells: 59 and 26 fps.">
</p>

Both draw through the same native renderer. The difference is the code before it: in a release build yours is machine code, and React Native's runs in a JavaScript engine.

| | Blood Native | React Native, `memo` | React Native, tuned by hand |
| --- | --- | --- | --- |
| Type a letter in a search of 50,000 names | **7.2 ms** | 93.7 ms | |
| 10,000 rows: select one | **2.1 ms** | 16.7 ms | 4.2 ms |
| Swap two | **4.1 ms** | 21.7 ms | 6.7 ms |
| Change every 10th | **6.0 ms** | 19.4 ms | 9.0 ms |
| Remove one | 16.8 ms | 31.1 ms | **10.4 ms** |
| Create the list | 28.5 ms | **28.1 ms** | 33.5 ms |
| Clear it | 6.1 ms | **3.8 ms** | 7.3 ms |
| 3,480 cells change in every frame | **59 fps** | 26 fps | 29 fps |

The time goes from an update until the new views are laid out. The numbers are the middle of 5 runs of a release build with React Native 0.88.2, on an iPhone 18 Pro simulator on an M4 Mac. [All results, and how to run them yourself](examples/bench)

In Expo Go, your code runs as JavaScript, and an update takes two to three and a half times as long as in React Native with `memo`. [`examples/speed`](examples/speed) compares that. A real phone, the start of the app and memory have not been measured.

## How it works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/how-it-works-dark.svg">
    <img src="docs/assets/how-it-works-light.svg" width="880" alt="Your Blood code is compiled to JavaScript for Expo Go and hot reload, to machine code for iOS and Android builds, and to WebAssembly for a browser preview. The first two draw native views through Fabric.">
  </picture>
</p>

Blood compares two versions of your screen and sends a short list of operations. In Expo, the host passes them to Fabric. In Plasma, [Blood computes the frames](standalone/layout/README.md) and the platform measures text and draws native views.

Expo Go can't load your machine code, and its JavaScript engine has no WebAssembly. So in development your code becomes JavaScript. A release build uses the machine code. [The whole story](docs/ARCHITECTURE.md) · [How I built it](https://erkamyaman.dev/posts/how-i-built-blood-native/)

<details>
<summary>Commands</summary>

In an app:

| Command | What it does |
| --- | --- |
| `npm start` | Expo's development server, for Expo Go or your own build |
| `npm test` | The app's tests |
| `npm run web` | The app in a browser, reloads when you save |
| `npm run doctor` | Checks what your computer needs |
| `npx expo run:ios`, `npx expo run:android` | Builds and opens your own app |
| `npx blood-native export <folder>` | Writes the browser version to a folder |
| `npx blood-native share` | Preview files for GitHub Pages. Add `--publish` to share [a link](docs/GUIDE.md#share-a-link) |

In this repository, `npm test` runs all tests and `npm run check` checks the types. [Contributing](CONTRIBUTING.md) has the rest.

</details>

## Limits

- **It is an early alpha,** made on 24 December 2026. Names can change. Blood itself is pre-alpha and says so.
- **Plasma is experimental.** Its layout runs left to right. Test on a physical device before shipping. The iPhone build needs signing and provisioning.
- **Android machine code requires arm64.** Expo can fall back to JavaScript. Plasma requires arm64 and has no JavaScript fallback.
- **A drag doesn't work inside something that scrolls.** The scroll view takes the finger after a few points.
- **Updates over the air** were tried by swapping the bundle by hand, not with EAS Update.

## Security and privacy

No account and no telemetry. Your code and your app's data stay on your computer and your phone. Expo's own tools send usage data unless you set `EXPO_NO_TELEMETRY=1`.

Don't build something that has to be safe on this yet: [what to know first, and how to report a problem](SECURITY.md).

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) has the setup and the tests. Please read the [code of conduct](CODE_OF_CONDUCT.md).

## Sponsors

<p align="center">
  Made in Türkiye 🇹🇷 by <a href="https://github.com/erkamyaman">erKam Yaman</a><br>
  X: <a href="https://x.com/erkamyaman_ng">@erkamyaman_ng</a><br>
  Blood Native is free and open source. If it helps your work, sponsoring keeps it going.
</p>

<p align="center"><sub>Your safety comes first: sponsors get a logo and a link here, and a shout-out on social media. No paid recommendations and no setup guides for third-party AI API resellers, so nothing here steers your code, keys or data somewhere you didn't choose.</sub></p>

<p align="center"><sub><b>There is no Blood Native coin or token.</b> Anyone offering or selling one is not affiliated with this project or with me, so don't trust anything shady or dodgy that uses these names.</sub></p>

<!-- sponsors:start, made by scripts/sponsors.mjs -->

<p align="center"><b>Platinum Sponsor</b></p>

<p align="center">
  <a href="https://coderabbit.link/er-kam" rel="sponsored"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/erkamyaman/rust-anything/main/docs/assets/sponsors/wall/coderabbit-dark.svg"><img src="https://raw.githubusercontent.com/erkamyaman/rust-anything/main/docs/assets/sponsors/wall/coderabbit-light.svg" width="360" alt="CodeRabbit"></picture></a>
</p>

<p align="center"><b>Gold Sponsor</b></p>

<p align="center">
  <a href="https://www.hydralabs.ai/pricing" rel="sponsored"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/erkamyaman/rust-anything/main/docs/assets/sponsors/wall/hydralabs-dark.svg"><img src="https://raw.githubusercontent.com/erkamyaman/rust-anything/main/docs/assets/sponsors/wall/hydralabs-light.svg" width="190" alt="HydraLabs"></picture></a>
</p>

<p align="center"><b>Domain Sponsor</b></p>

<p align="center">
  <a href="https://www.atakdomain.com/" rel="sponsored"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/erkamyaman/rust-anything/main/docs/assets/sponsors/wall/atak-domain-dark.svg"><img src="https://raw.githubusercontent.com/erkamyaman/rust-anything/main/docs/assets/sponsors/wall/atak-domain-light.svg" width="190" alt="Atak Domain"></picture></a>
</p>

<p align="center"><b>Sponsors</b></p>

<p align="center">
  <a href="https://github.com/sponsors/erkamyaman"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/erkamyaman/rust-anything/main/docs/assets/sponsors/wall/people-dark.svg"><img src="https://raw.githubusercontent.com/erkamyaman/rust-anything/main/docs/assets/sponsors/wall/people-light.svg" width="800" alt="Santosh Yadav, Hakan Soytürk, Ali Yilmaz, Fatih Uzuntaş, bugrcvi, Azazel, Poyraz Avsever, HyunJI"></picture></a>
</p>

<p align="center"><b>Past Sponsors</b></p>

<p align="center">
  <a href="https://github.com/sponsors/erkamyaman"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/erkamyaman/rust-anything/main/docs/assets/sponsors/wall/past-dark.svg"><img src="https://raw.githubusercontent.com/erkamyaman/rust-anything/main/docs/assets/sponsors/wall/past-light.svg" width="800" alt="Ashley Hunter, starwish.ing, omerrgoren"></picture></a>
</p>

<!-- sponsors:end -->

<p align="center">
  <a href="https://github.com/sponsors/erkamyaman"><img src="assets/badges/sponsor.svg" alt="Become a sponsor"></a>
  <a href="https://buymeacoffee.com/erkamyaman"><img src="assets/badges/coffee.svg" alt="Buy me a coffee"></a>
</p>

<p align="center">Sponsoring as a company, or anything else? <a href="mailto:hello@rustanything.ai">hello@rustanything.ai</a></p>

## License

[MIT](LICENSE)

Thanks to [samar-58](https://github.com/samar-58) for [Venule](https://github.com/samar-58/venule), which inspired the `add` command, and [tuancookiez-hub](https://github.com/tuancookiez-hub) for [Bone Native](https://github.com/tuancookiez-hub/bone-native), which showed how to keep native features optional.

Blood Native is an independent project. It is not affiliated with, made or endorsed by Anomaly, who make Blood, or by Expo, Meta or the authors of ng-native.

The logo and the pictures are set in [Anton](https://github.com/googlefonts/AntonFont), the font of Blood's own wordmark, and [OpenMono](https://github.com/anomalyco/openmono), Anomaly's font for code. Both are under the SIL Open Font License.
