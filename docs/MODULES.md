# Typed Expo modules

Turn the methods and events your app uses into Blood functions. The compiler checks argument order, message constructors and result handling. The host keeps its existing [module contract](GUIDE.md#expo-modules). No extra JavaScript runs in the app.

## Choose a binding

Run `npx blood-native add --list` to see the recipe names and npm packages. Try `npx blood-native add gyroscope --dry-run`, then remove the flag to install and generate the file. The CLI leaves edited bindings alone. Each recipe exposes specific native methods. Check the [contracts](../packages/blood-native/tools/recipes) for the exact calls and result types.

| Recipe | Supported operations |
| --- | --- |
| battery, network | Battery level and connectivity, with change events |
| accelerometer, gyroscope, magnetometer, barometer | Availability and readings while subscribed |
| clipboard | Whether text or an image is available |
| brightness, screen-orientation, keep-awake | Brightness, orientation and lock, awake state |
| device | Device type and uptime |
| local-authentication, secure-store | Biometric hardware, enrollment and support for protected storage |
| location | Whether location services are enabled |
| mail-composer, sms, store-review | Whether the system action is available |
| speech | Whether speech is active |
| camera | Check and request camera and microphone access |
| calendar, contacts | Check and request calendar or contact access |
| image-picker | Check and request camera and media library access. Pass false for read access or true for write only |
| location-permissions | Check and request foreground or background access |
| notification-permissions | Check notification access |
| badge | Read and set the app badge count |
| splash-screen | Hide the splash screen |
| display-brightness | Set brightness from 0 to 1 |
| orientation-lock | Apply an Expo orientation lock by its numeric value |
| review-prompt | Ask the store to show its review prompt |

A capability check never grants permission. Test the actual interaction on a device. The compiler test generates all 29 recipes together. It does not exercise every native package on a phone.

## Handle permissions

Configure [Expo permissions](https://docs.expo.dev/guides/permissions/) and rebuild the app before requesting access. Installing a binding does not set usage descriptions. Use `get_camera_permission` to check first. Call `request_camera_permission` only after a user chooses a camera feature. A successful call can return a denial. Read `granted` and `canAskAgain` before deciding whether to offer another request or direct the user to Settings. Ask for foreground location before background access.

A completed review request does not guarantee that the store showed a prompt. Run actions once per user intent and handle missing modules and failed calls.

## Add battery support

From an app with its dependencies installed, run these commands with a CLI built from this checkout.

```sh
npx blood-native add battery --dry-run
npx blood-native add battery
```

The first command prints the plan without writing files. The second runs the app’s local Expo CLI to install `expo-battery` if needed. It creates `battery.blood` in the app’s source folder with `battery_level`, `battery_changes` and `BatteryReading`. It leaves your screen alone. See the [example screen](../examples/power/src/main.blood) for how to use them.

Run it again to check what’s already there. If you edited the file, the command stops before installing anything. If Expo fails it may have changed your dependency files. Check the diff before retrying. Rebuild a custom development client if it lacks the native module.

Battery is the first built-in package. For other modules, [write a contract](#write-a-contract).

Thanks to [Venule’s library installer](https://github.com/samar-58/venule/blob/d8afc055c9406637b480e7125943c72d31ba0b18/tools/cli/src/libraries.ts#L393) for the idea of protecting local edits and [Bone Native’s feature selection](https://github.com/tuancookiez-hub/bone-native/blob/5835911f503a6eb320366f8878659f6c2e7d33bf/tools/features.py) for the optional dependency model.

## Network and motion

Run `npx blood-native add network` to install `expo-network`. Ask for `network_state` when the screen opens and listen with `network_changes`. Both return a `NetworkReading` on success. Its `isConnected` flag tells you whether the phone has a connection. A connected phone can still fail to reach your server. Keep a retry action and handle failed requests.

Run `npx blood-native add accelerometer` to install `expo-sensors`. Check `accelerometer_available` first. While the screen is open, use `acceleration_changes` to get `x`, `y` and `z` in g. Test on a phone and keep a touch control for devices without a sensor. Check your build's motion permission settings.

Both commands support `--dry-run`. Use the same message pattern as the battery example below and give each listener its own key. Treat missing or malformed readings as unknown.

Thanks to the authors of [Venule](https://github.com/samar-58/venule) and [Bone Native](https://github.com/tuancookiez-hub/bone-native) for showing how other Blood apps handle device features. These recipes use Expo's native modules.

## Try the battery example

[`examples/power`](../examples/power) is a runnable battery example built from the generated bindings. From a checkout with dependencies installed, run its simulated tests:

```sh
node packages/blood-native/bin/blood-native.mjs test --project examples/power
```

The example tests the initial reading, a change event arriving before an older answer, an unavailable module, a failed read and a malformed result. Tests use a fake screen and simulated replies. Its [screen](../examples/power/src/main.blood) and [generated bindings](../examples/power/src/battery.blood) live in the example.

To try it on a phone, install the workspace dependencies once and start the example from its own folder:

```sh
npm install
cd examples/power
npx expo start
```

Open the project in Expo Go, or use a development build with `expo-battery` installed. A device that reports a negative battery level shows **Unknown**. If a module isn't included in Expo Go, make a development build with the module installed.

## Calendar events

[`examples/calendar`](../examples/calendar) lists the events of one day with `expo-calendar`. The package is optional: add it only to an app that shows a calendar, because it declares calendar permissions. The calendar recipe covers permissions. The example also uses JavaScript to calculate the start and end of the day.

## Write a contract

[The sample](../packages/blood-native/tools/recipes/battery.json) uses the native module name from [ExpoBattery](https://github.com/expo/expo/blob/main/packages/expo-battery/src/ExpoBattery.ts) and the event name from [Expo’s battery library](https://github.com/expo/expo/blob/main/packages/expo-battery/src/Battery.ts). Check these names against your installed version. The `module` command reads JSON locally. It does not inspect installed packages or add native permissions.

Each binding has a Blood name in `as`, one native `method` or `event`, an optional array of positional `args` types and a `returns` type. Use `namespace` at the top level if your app uses a namespace other than `app`. Choose names unique across your app.

```json
{
  "module": "ExpoBattery",
  "bindings": [
    { "method": "getBatteryLevelAsync", "as": "battery_level", "returns": "f64" },
    { "event": "Expo.batteryLevelDidChange", "as": "battery_changes", "returns": "BatteryReading" }
  ]
}
```

For a custom contract, run `npx blood-native module battery.json > src/custom.blood` in an app without the built-in battery bindings. Declare named response types such as `BatteryReading` in your app. The built-in recipes supply their own records. Give the output its own file. Shell redirection truncates an existing file even if generation fails. In PowerShell, write the file with `| Out-File -Encoding ascii src/custom.blood` instead of `>`.

Declare the record in your app. Blood derives the JSON codec at compile time. Match field names to the native payload.

```blood
@derive(Eq, std.Json)
pub struct BatteryReading { pub batteryLevel: f64 }
```

Inside `draw`, pass the view, a stable task key, any positional arguments and a closure that turns the result into a message.

```blood
battery_level(mut v, "power") { move result => .Power(move result) }
battery_changes(mut v, "changes") { move result => .Changed(move result) }
```

The generated `BatteryLevelResult` and `BatteryChangesResult` each have four cases.

| Case | Meaning |
| --- | --- |
| `.Ok(value)` | A typed value. Check domain constraints such as the range of a battery reading in the app. |
| `.Missing` | The host reported status 404, for example when the module is absent. If you add its package, build the app again. A reload is not enough. |
| `.Failed(reason)` | The host reported another failure. Avoid displaying sensitive details. |
| `.Invalid` | An otherwise successful response could not be decoded. |

Supported types are `bool`, `i32`, `u32`, `f64`, `str` and named records deriving `Eq` and `std.Json`. For methods that return no value, use `"returns": "void"`. The success case is `.Ok` with no payload. Events still require a value type. Arguments use JSON encoding. The existing host sends strings as raw text and other values as JSON. A `str` return therefore accepts any successful body as text. Use a record when the distinction matters. Keep using `v.call` for other shapes and `cmds.call` for commands that need no answer.

Removing a task ignores its late answers and removes an event listener. A native promise already running may finish. Grant permissions through the module’s own API, and handle denial in the app.
