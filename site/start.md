## Run it with Plasma

Plasma builds a native app from your Blood code. Open the [setup guide](https://github.com/erkamyaman/blood-native/tree/main/standalone#try-tour) to install the matching Blood compiler and platform tools. Then get the source.

```sh
git clone https://github.com/erkamyaman/blood-native.git
cd blood-native
export PATH="$PWD/standalone:$PATH"
```

### iOS

On an Apple silicon Mac, open an iPhone simulator in Xcode. With one simulator running, start Tour.

```sh
plasma doctor ios
plasma run ios examples/tour
```

### Android

Start an ARM64 emulator. Replace `emulator-5580` with the serial from `adb devices`.

```sh
plasma doctor android
plasma run android examples/tour emulator-5580
```

Create your own copy of Counter with `plasma create firstapp`. Change the button label in `firstapp/src/main.blood` and run the same command with `firstapp` in place of `examples/tour`.
