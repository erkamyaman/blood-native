# Blood Native

Write iOS and Android apps in [Blood](https://blood-lang.org), the new compiled language by [Anomaly](https://github.com/anomalyco/blood). You get real native views, built and run with [Expo](https://docs.expo.dev).

The language is theirs, this library is not. Blood Native is an independent project and is not affiliated with Anomaly.

This is an early alpha. Names can change, and Blood itself is pre-alpha.

## Start

You need [Node](https://nodejs.org) 22.13 or newer, [Blood](https://blood-lang.org) 0.0.20, and a clang that can write WebAssembly (`brew install llvm lld`, or the NDK from Android Studio).

```sh
npx blood-native doctor
npx blood-native new my-app
cd my-app
npx expo start
```

If you have another version of Blood, it downloads 0.0.20 the first time you build an app.

`doctor` checks your tools and says what is missing. `new` writes the app and installs its packages. Then scan the QR code with Expo Go, or press `i` or `a` for a simulator. The app is `src/main.blood`, and it reloads when you save.

To build your own copy of the app instead of using Expo Go, you also need Xcode or Android Studio: `npx expo run:ios` or `npx expo run:android`.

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

`State` is what the app remembers, `Msg` is what can happen, `on` changes the state and `draw` describes the screen.

Its test runs on your computer, without a phone, with `npx blood-native test`:

```blood
test "a tap counts" {
    let t = native.Test.open<State, Msg>(State {}, draw, on)
    t.tap("page/tap")
    assert t.text("page/count") == "1"
    assert t.called("haptics", "play") == "[\"success\"]"
}
```

A new app comes with an `AGENTS.md` that explains all of this to a coding agent.

## How it runs

| | Your Blood code is |
| --- | --- |
| Expo Go, development and hot reload | JavaScript |
| Release builds for iOS and Android | machine code |
| `npx blood-native web`, the browser preview | WebAssembly |

In a release build, one update is less work than in React Native: 12.8 ms against 21.1 ms to open 500 rows, 8.4 ms against 18.6 ms to change all of them (medians on an iPhone simulator). In development your code runs as JavaScript, and that is slower than React Native.

## Limits

- Android needs a 64-bit ARM phone with Android 9 or later. iOS needs 17 or later.
- It was tried on the iOS simulator and the Android emulator, not on a real phone yet.
- Rows of a long list share one height.
- There are no tabs, drag gestures or video yet, and no way to use another library's native view.

## License

MIT. Blood Native is not affiliated with, made or endorsed by Anomaly, who make Blood, or by Expo, Meta or the authors of ng-native.

### No crypto token

Blood Native has no coin or token and never will. A token using its name or mine is not ours. Please don't buy it.
