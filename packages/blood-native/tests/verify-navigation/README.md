# Back loses the inbox

This app has a deliberate navigation bug. Open a message and tap Back to Inbox. The tab still says Inbox, but the screen says Unavailable and the Open button is gone.

The [rule](verify.json) checks that the title reads Inbox whenever the Inbox tab is active. It leaves the choice of taps to `blood-native verify`. The [Maestro flow](regression.yaml) checks the same bug independently on a native build.

To check the same taps on Plasma, start an iPhone simulator or Android emulator. Set `platform` to `ios` or `android` and `device` to its UDID or emulator serial. From the repository root, run the following commands.

```sh
app="$(mktemp -d)/inbox"
cp -R packages/blood-native/tests/verify-navigation "$app"
standalone/plasma run "$platform" "$app" "$device"
maestro --device "$device" test "$app/regression.yaml"
```

Maestro should fail on the check for Open after Back to Inbox. Change `s.screen = 2` to `s.screen = 0` in `$app/src/main.blood` and repeat the last two commands. Back should now return to the inbox.
