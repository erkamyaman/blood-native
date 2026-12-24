<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
    <img src="assets/logo.svg" width="460" alt="Blood Native">
  </picture>
</h1>

<p align="center"><b>Write iOS and Android apps in Blood. Real native views, run with Expo.</b></p>

<p align="center">
<a href="https://www.npmjs.com/package/blood-native"><img src="https://img.shields.io/npm/v/blood-native?style=flat&label=npm&color=C4122F&labelColor=16090C" alt="Version on npm"></a>
<a href="#license"><img src="https://img.shields.io/badge/license-MIT-C4122F?style=flat&labelColor=16090C" alt="MIT license"></a>
<a href="https://blood-lang.org"><img src="https://img.shields.io/badge/Blood-0.0.20-C4122F?style=flat&labelColor=16090C" alt="Blood 0.0.20"></a>
<a href="https://docs.expo.dev"><img src="https://img.shields.io/badge/Expo_SDK-58-C4122F?style=flat&labelColor=16090C" alt="Expo SDK 58"></a>
<a href="#where-it-runs"><img src="https://img.shields.io/badge/iOS_17%2B,_Android_9%2B-C4122F?style=flat" alt="iOS 17 and later, Android 9 and later"></a>
<a href="#limits"><img src="https://img.shields.io/badge/status-early_alpha-C4122F?style=flat&labelColor=16090C" alt="Early alpha"></a>
</p>

[Blood](https://blood-lang.org) is a new compiled language by [Anomaly](https://github.com/anomalyco/blood). That is the whole point of this project: you write a phone app in their language. The screens, the logic, the motion and the tests are all Blood.

Blood Native draws your program straight onto React Native's Fabric renderer, so your screen is made of real iOS and Android views and React is never in the render path. You create, run, hot reload and build the app with Expo.

> The language is theirs, this library is not. Blood Native is an independent project and is not affiliated with Anomaly.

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

[Start](#start) · [An app](#an-app) · [Hot reload](#hot-reload) · [What you get](#what-you-get) · [Where it runs](#where-it-runs) · [Speed](#speed) · [How it works](#how-it-works) · [Limits](#limits) · [Guide](docs/GUIDE.md)

## Start

You need [Node](https://nodejs.org) 22.13 or newer, [Blood](https://blood-lang.org) 0.0.20, and a clang that can write WebAssembly (`brew install llvm lld`, or the NDK from Android Studio).

```sh
npx blood-native doctor
npx blood-native new my-app
cd my-app
npx expo start
```

If you have another version of Blood, it downloads 0.0.20 the first time you build an app. [The guide](docs/GUIDE.md#the-version-of-blood) says how to choose another one.

`doctor` checks your tools and says what is missing. `new` writes the app and installs its packages. Then scan the QR code with Expo Go, or press `i` or `a` for a simulator. The app is `src/main.blood`.

To build your own copy of the app instead of using Expo Go, you also need Xcode or Android Studio: `npx expo run:ios` or `npx expo run:android`.

[Guide](docs/GUIDE.md) · [For coding agents](template/AGENTS.md) · [Architecture](docs/ARCHITECTURE.md)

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

## Hot reload

<p align="center">
  <img src="docs/assets/hot-reload.gif" width="880" alt="A title and a color are changed in the code. The phone follows after each save and the count stays at 3.">
</p>

Save a `.blood` file and the phone follows, with its state kept. In Expo Go on an Android emulator that took 0.9 to 1.5 seconds from the save to the screen. If the code doesn't compile, the phone shows the file, the line and the message until it does.

## What you get

- **Native views.** Text, images, scroll views, long lists, fields, switches, pull to refresh and spinners. A step sends only what changed.
- **Native screens.** Stacks, headers, modals and sheets with the system's own back gesture. A screen is open because you draw it.
- **Layout and style as values.** Flexbox, gradients, shadows and dark mode. A misspelled style is a compile error.
- **Requests and timers that clean up.** They live as long as you draw them. A row that scrolls away stops its request.
- **Expo modules by name.** `v.call("power", "ExpoBattery", "getBatteryLevelAsync", "[]")`, without glue code.
- **Motion in Blood.** Springs run in your compiled code, frame by frame, and follow "Reduce motion".
- **Tests without a phone.** Tap, type, answer a request, let time pass, and read the screen.
- **A browser preview.** `npm run web` opens the same app in a browser.

| Your question | Answer |
| --- | --- |
| Do I need to know React Native? | No. Its layout documentation helps, because the style names are nearly the same. |
| Can I use React components? | No. React never runs. Expo's native modules work. |
| Which apps should I read first? | [`counter`](examples/counter) is 34 lines and [`news`](examples/news) is 160. [`tour`](examples/tour) shows one feature per page in 312, and [`pint`](examples/pint) is a whole app in 501. |
| Can my coding agent write this? | Every new app has an [`AGENTS.md`](template/AGENTS.md) that explains Blood and this library. |
| Do I need a Mac? | For iOS builds, yes. |

## Where it runs

What was tried so far, on one Mac:

| | iOS | Android |
| --- | --- | --- |
| Expo Go | Simulator, iOS 27.2: a new app, Tour, Pint, hot reload | Emulator, Android 16: a new app, Pint, hot reload |
| Release build | Simulator, iOS 27.2: Pint and News as machine code | Emulator, Android 16: Tour, Pint, News and Counter as machine code |
| A real phone | Not tried yet | Not tried yet |

In the Android release build of Pint, the compiled app with its logic, view tree, diff and springs is a library of 384 KB. The rest of the 30 MB is React Native, Expo and the JavaScript copy.

## Speed

In a release build, one update is less work than in React Native. Both had the same screen, 500 rows in a plain scroll view, on an iPhone 18 Pro simulator on an M4 Mac:

| | Open 500 rows | Change 1 row | Change all 500 rows |
| --- | --- | --- | --- |
| **Blood Native** | 12.8 ms | 5.9 ms | 8.4 ms |
| React Native, rows in `memo` | 21.1 ms | 8.3 ms | 18.6 ms |
| React Native, plain rows | 21.3 ms | 14.4 ms | 18.2 ms |
| Blood Native as JavaScript, as in Expo Go | 50.4 ms | 28.6 ms | 39.4 ms |

A release build needs about 45 to 70 percent of the time that React Native with `memo` needs. While you develop, your code runs as JavaScript and is slower than React Native.

The numbers are the time on the JavaScript thread for one update, with React Native's own layout in it: the middle of three to six launches with 221 updates each.

Scrolling and moving between screens is the same native code in both. A real phone, the start of the app and memory have not been measured. [Run it yourself](examples/speed)

## How it works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/how-it-works-dark.svg">
    <img src="docs/assets/how-it-works-light.svg" width="880" alt="Your Blood code is compiled to JavaScript for Expo Go and hot reload, to machine code for iOS and Android builds, and to WebAssembly for a browser preview. The first two draw native views through Fabric.">
  </picture>
</p>

React Native's renderer isn't tied to React. Blood compares two versions of your screen and sends a short list of operations, and a small host passes them to the renderer. The idea comes from [ng-native](https://github.com/coralogix/ng-native), which does this for Angular.

Expo Go can't load your machine code, and its JavaScript engine has no WebAssembly. So in development your code becomes JavaScript. A release build uses the machine code. [The whole story](docs/ARCHITECTURE.md)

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

In this repository, `npm test` runs all tests and `npm run check` checks the types. [Contributing](CONTRIBUTING.md) has the rest.

</details>

## Limits

- **It is an early alpha,** made on 24 December 2026. Names can change. Blood itself is pre-alpha and says so.
- **It was tried on a simulator and an emulator,** not on a real phone yet.
- **Android needs a 64-bit ARM phone** with Android 9 or later. iOS needs 17 or later.
- **Rows of a long list share one height.**
- **There are no tabs, drag gestures or video yet,** and no way to use another library's native view.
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

<p align="center">
  <a href="https://coderabbit.link/er-kam">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/sponsors/coderabbit-dark.svg">
      <img src="docs/assets/sponsors/coderabbit-light.svg" width="800" alt="Company sponsor: CodeRabbit">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://www.hydralabs.ai/pricing" rel="sponsored">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/sponsors/hydralabs-dark.svg">
      <img src="docs/assets/sponsors/hydralabs-light.svg" width="800" alt="Company sponsor: HydraLabs">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://www.atakdomain.com/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/sponsors/atak-domain-dark.svg">
      <img src="docs/assets/sponsors/atak-domain-light.svg" width="800" alt="Domain sponsor: Atak Domain">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://github.com/sponsors/erkamyaman">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/sponsors/sponsors-dark.svg">
      <img src="docs/assets/sponsors/sponsors-light.svg" width="800" alt="Sponsors: Santosh Yadav, Hakan Soytürk, Ali Yilmaz, Ashley Hunter, Fatih Uzuntaş, bugrcvi, starwish.ing, omerrgoren">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://github.com/sponsors/erkamyaman"><img src="https://img.shields.io/badge/Become_a_sponsor-%E2%9D%A4-db61a2?style=for-the-badge&logo=githubsponsors&logoColor=white" alt="Become a sponsor"></a>
  <a href="https://buymeacoffee.com/erkamyaman"><img src="https://img.shields.io/badge/Buy_me_a_coffee-%E2%98%95-FFDD00?style=for-the-badge&logo=buymeacoffee&logoColor=black" alt="Buy me a coffee"></a>
</p>

<p align="center">Sponsoring as a company, or anything else? <a href="mailto:hello@rustanything.ai">hello@rustanything.ai</a></p>

## License

[MIT](LICENSE)

Blood Native is an independent project. It is not affiliated with, made or endorsed by Anomaly, who make Blood, or by Expo, Meta or the authors of ng-native.

The logo and the pictures are set in [Anton](https://github.com/googlefonts/AntonFont), the font of Blood's own wordmark, and [OpenMono](https://github.com/anomalyco/openmono), Anomaly's font for code. Both are under the SIL Open Font License.
