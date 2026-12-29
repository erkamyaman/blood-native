# Switchblade on Plasma

An independent mobile port of the search matcher and calculator from [Anomaly's Switchblade](https://github.com/anomalyco/switchblade). The matched commands run inside a Plasma app. The screen uses native text fields, buttons and scrolling on iOS and Android. The app needs no desktop connection, Expo or JavaScript runtime.

## Run

From the Blood Native repository root, follow the [Plasma setup](../../standalone/README.md) and boot a simulator or emulator. Set the device IDs to values from `xcrun simctl list devices booted` or `adb devices`.

```sh
standalone/plasma run ios examples/switchblade "$IOS_UDID"
standalone/plasma run android examples/switchblade "$ANDROID_SERIAL"
```

Type `bnd` to find Blood Native docs, or `15% of 240` to get 36. Tap a result to run it. Enter runs the selection. Swipe left or right on the heading or use the arrow buttons to move through results. The last action gets a small boost during this session.

Use Command on iOS or Control on Android with K to clear and focus, J for next and P for previous. Plasma apps opt into these keys with the shortcuts dictionary in plasma.json. The host sends `plasma-key://k` and related events to on_link. Treat shortcut events as untrusted input. Here they only change focus or selection.

## Add a command pack

The checked-in [manifest](switchblade.toml) uses Switchblade schema 1. Additional trusted packs can contribute HTTPS links or one trailing query argument, such as `https://example.org/search?q={arg}` with an `arg` label. Select Search issues, enter a query, then confirm to open the browser. Typing alone never sends the query.

```sh
python3.12 examples/switchblade/import_pack.py /path/to/another/switchblade.toml
```

Rebuild after importing. Run the importer without additional paths to restore the bundled commands. This is a build-time subset. Desktop scripts, local process execution, WASM plugins, global app and file indexing, and system-wide hotkeys are outside this port. See the [desktop extension](../../integrations/switchblade/README.md) to control the developer tools from a Mac.

## Tests

```sh
node packages/blood-native/bin/blood-native.mjs test --project examples/switchblade
python3.12 -B examples/switchblade/test_import.py
python3 standalone/tests/packaging.py
maestro --device "$DEVICE" test examples/switchblade/regression.yaml
```

The Maestro flow copies the result 36 to the test device clipboard. Use a simulator or emulator.

## Credits

Thanks to Kit Langton and the Switchblade contributors. The matcher, calculator, math parser and their test suites are adapted from [Switchblade ba32d49](https://github.com/anomalyco/switchblade/tree/ba32d49061ce441dadd44fea51d0004d207e6220/src). The helper functions in terms.blood come from search/search.blood, input/text.blood and calc/datetime.blood in that revision. These files use the app namespace here. The mobile ranking, UI, shortcuts and pack importer live in Blood Native. See the [MIT license](LICENSE-Switchblade).
