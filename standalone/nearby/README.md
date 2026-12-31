# Nearby

The [sample](src/main.blood) looks for a Bluetooth LE battery service, reads a characteristic or reads text from an NFC tag. Start one action at a time. **Cancel** removes the task from the view.

```sh
standalone/plasma run android standalone/nearby emulator-5586
standalone/plasma run ios standalone/nearby
```

If several simulators are running, append the chosen simulator UDID. A simulator can exercise the UI and unavailable states. Use physical hardware for the checks below.

## Configure access

Copy only the permissions you use from [plasma.json](plasma.json). Each value explains why your app needs access. No extra kit is required. Rebuild after changing permissions.

- Android 12 and newer request Nearby devices on first use. With no location permission, Android receives the `neverForLocation` declaration and may filter some beacons. Use that configuration only if your app never infers location from scans. On older Android versions the app requests fine location for BLE scans. See [Android Bluetooth permissions](https://developer.android.com/develop/connectivity/bluetooth/bt-permissions).
- On iPhone, enable Near Field Communication Tag Reading on the App ID before signing an NFC build. The unsigned device build writes the TAG entitlement into `.build/standalone/device/identifier.plist`. Merge it into your app's signing entitlements using a matching profile and your team's application identifier. See [Apple's NFC example](https://developer.apple.com/documentation/corenfc/building-an-nfc-tag-reader-app).

## Call from Blood

Use `v.call(key, module, method, args)` inside a conditional block in `draw`. The arguments are a JSON array. Keep the task visible until it finishes or the user cancels. Start it only after deliberate user input. The sample demonstrates both paths.

| Module | Method | Arguments | Response body |
| --- | --- | --- | --- |
| bluetooth | scan | One service UUID | Signal strength of the first advertising match in dBm |
| bluetooth | read | Service UUID, characteristic UUID | Base64 bytes from the first matching peripheral |
| nfc | read | None | First NDEF text record |
| nfc | write | One nonempty string, up to 512 UTF-8 bytes | Empty on success |

Use full UUID strings such as `0000180f-0000-1000-8000-00805f9b34fb`. Each BLE request starts a new scan and ends after one result or a 15 second timeout. Two scans can find different devices. Use this for public, read-only data. There is no pairing flow, persistent connection or subscription.

NFC requests time out after 30 seconds. **Writing replaces the NDEF message.** Show the text and ask the user to confirm before starting. Never write from a passive screen load. Only use disposable writable tags for tests. Cancellation cannot undo a write already sent to the tag. The sample reads only.

```blood
if s.confirmed {
    v.call("write", "nfc", "write", "[${std.json.encode(s.text)}]") { move r => .Written(r.ok) }
}
```

Handle the reply by setting `confirmed` back to false. Common statuses include 400 for invalid arguments, 403 for denied access, 408 for timeout, 409 for busy, 499 for an interrupted session and 503 for unavailable hardware or an unsuccessful operation.

## Verify

Run `standalone/tests/nearby.sh` with `android`, `ios-sim` or `ios`. The tests build the sample, check cancellation and retry in Blood, and inspect the package. They do not establish radio connectivity.

On real devices, test denied access, a disabled radio, cancellation and retry. Use a known battery peripheral and compare the decoded byte with its battery level. Read a tag with non-ASCII text, then test a separate write flow with a spare tag, a read-only tag and a tag too small for the message. Confirm the result with another reader.
