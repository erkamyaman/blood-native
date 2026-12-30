# Blood Native in Switchblade

Search for Blood Native in the macOS launcher to run the CLI on one local Plasma app. Commands use your local checkout and toolchain. No server is needed.

## Setup

Install Switchblade and Node. Set up [Plasma](../../standalone/README.md), put Blood on PATH and boot your simulator. Install Maestro for replay. From this checkout run the following with your own app and booted simulator ID.

```sh
xcrun simctl list devices booted
node integrations/switchblade/pack.mjs create "$APP" "$HOME/.config/switchblade/extensions/blood-native" "$IOS_UDID"
```

An optional fourth value after the app, folder and iOS ID selects an Android emulator serial. Use a dash for the iOS ID when targeting only Android. The pack saves local paths in project.json. Keep the checkout in place and the generated folder private. Only add trusted apps and flows. To remove the pack, move its folder out of extensions. To change projects or toolchains, generate a fresh folder.

## Try the Inbox bug

Copy packages/blood-native/tests/verify-navigation to a new directory and use it as APP above. Search for Blood Native in Switchblade. Results open in the default text editor.

1. **Find UI bugs** uses verify.json. On the Inbox example, Open then Back to Inbox leads to Unavailable. The verifier writes two tests in src/verified_regression_tests.blood. Exit 1 in the raw CLI report means a failure was found.
2. **Run regression tests** runs the saved tests. Both should fail before the fix.
3. **Launch on iPhone** installs the normal simulator app. Wait for the build to finish.
4. **Replay on iPhone** runs the project's regression.yaml through Maestro against the installed app. It checks the same interaction independently of the generated tests.
5. **Record taps on iPhone** launches a separate recorder build with the expected view path from verify.json. Tap Open and Back to Inbox.
6. **Inspect iPhone trace** reads the recorded steps. The recorder leaves the expected text blank.

Change `s.screen = 2` to `s.screen = 0` in the copy of src/main.blood. Keep the generated tests and run them again. Relaunch the normal build before replaying Maestro. The Android actions use the same workflow with a booted emulator. Run builds one at a time.

## See where a replay failed

When a Maestro assertion fails, Replay opens the screenshot from that step in macOS Preview. Switchblade launches the command. The image opens separately. For the Inbox bug, look for **Unavailable** after **Open → Back to Inbox**. The report includes the PNG path and keeps the failing exit code.

Each replay gets a private temporary directory. Maestro can save app content and device logs there. Check the files before sharing and delete the directory when finished. A passing replay, a failed launch or a Maestro version without step screenshots leaves you with the text report only. **Find UI bugs** runs without a device and does not capture screens.

To run without opening windows, set `BN_NO_OPEN=1` when invoking the pack directly.

```sh
BN_NO_OPEN=1 node integrations/switchblade/pack.mjs replay-ios "$HOME/.config/switchblade/extensions/blood-native/project.json"
```

## Check a Switchblade upgrade

Set `SWITCHBLADE_BIN` to the Switchblade executable and run this from the repository root.

```sh
SWITCHBLADE_BIN=/Applications/Switchblade.app/Contents/MacOS/switchblade node --test integrations/switchblade/pack.test.mjs
```

This generates the launcher pack in a temporary folder and runs `ext validate` on both manifests. It checks the command counts and fails on warnings. It does not install a pack or run its commands. Without the variable, Node skips the external validator and still tests pack generation.
