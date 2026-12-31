# Blood Native Plasma on iOS

This experimental target uses the same [Tour sources](../../examples/tour/src) and [Blood runtime](../../blood/native) as Expo. It builds an arm64 simulator app with Blood 0.0.28, Xcode and the local Blood layout package. Node, npm, Expo, Metro and React Native are absent from this build path.

Boot an Apple silicon iPhone simulator running iOS 17.4 or newer. From the repository root, run

```sh
standalone/ios/run.sh
standalone/ios/tests/run.sh
```

Pass a simulator UDID as the first argument when several are booted. The test command also builds and launches Tour, checks its direct linked frameworks and packaged files, then runs module and renderer tests. The renderer tests inject events into the real engine. Test gestures and assistive technology separately.

Tap **Explore demos**. Try Pulse, the input form, a sheet and the jump to row 5,000. To start on one page for a screenshot, run

```sh
SIMCTL_CHILD_TOUR_PAGE=springs xcrun simctl launch --terminate-running-process booted dev.bloodnative.tour.standalone
```

## What runs where

Blood owns state, messages, drawing, reconciliation, springs and the Liquid wave simulation. The Swift host decodes Blood operations, applies frames from the Blood layout engine to UIKit views and maps system calls to Apple frameworks. Liquid draws a one-dimensional wave with Core Graphics in place of the Expo demo's WebGL simulation. The SVG subset supports the Tour artwork. Native video uses AVPlayer. The remote sample needs a connection.

The target uses a separate bundle identifier and the bloodtour URL scheme. The Expo project's dependencies and launch commands stay unchanged. Build outputs live under .build/standalone, outside the Tour source tree.

## Runtime traps

If Blood reports a trap while opening the app, stepping or fetching a larger result, Plasma stops sending events and cancels tasks that support cancellation. Queued work such as SQLite writes can still finish, but Plasma discards late replies. If the failed engine closes cleanly, the last committed screen stays behind a restart prompt. When a trap also prevents cleanup, quit from the app switcher and reopen the app to free the failed runtime. Restarting opens a new app state and does not retry the failed action. Unsaved changes may be lost.

The engine test in `standalone/ios/tests/trap/run.sh` injects failures at all three boundaries. After building Tour, run `standalone/ios/tests/recovery.sh "$IOS_UDID"` to test the prompt in a separate simulator app. It fails the first open, restarts, then fails a step when opening the menu. At each prompt it checks that the button receives the center hit and triggers its UIKit action. After the second restart it opens the menu, injects a step failure with failed cleanup and checks that only the quit instructions appear. Test VoiceOver, malformed operations and native crashes separately.

## Adding a module

Register a method in a Swift extension of Modules, then install it alongside installServices in App.swift. The Blood side calls the method using the existing view call API.

```blood
v.call("language", "locale", "current", "[]") { move reply => .Language(reply.body.clone()) }
```

The app supplies its own Language message. The first string identifies the request within the view. The next two choose the module and method. The final string encodes a JSON argument array. Complete each request once with success, status and text. Use registerCancellable for work that should stop when its view disappears. See [Services.swift](Services.swift) for URLSession and [Storage.swift](Storage.swift) for Keychain.

See [coverage and remaining work](../../docs/STANDALONE-COVERAGE.md). This simulator target does not provide device signing, Android, arbitrary third-party modules or hosted build services. Check camera preview, QR scanning, motion and tactile feedback on hardware before release.

## Local database

The iOS host registers [sqlite.execute](Database.swift). Pass one SQL statement and one array of positional bindings. Use placeholders for data, including user input. An example argument array is

```json
["SELECT name, score FROM entries WHERE score >= ? ORDER BY score DESC LIMIT ?", [90, 20]]
```

The app creates its own schema first. A successful reply contains JSON in the response body.

```json
{"columns":["name","score"],"rows":[["Ada",98],["Sam",95]],"changes":0}
```

Bindings and results support signed 64-bit integers, finite real numbers, strings, null and blobs represented by a single field such as `{"base64":"AAH/"}`. Boolean bindings become 1 or 0. The host serializes requests off the main thread and opens the same database in Application Support for each statement with foreign keys enabled. This version accepts one statement per call and disables attachments, pragmas and explicit transactions. Invalid statements or bindings return 400, constraints return 409 and database failures return 500. Use bounded queries because each result is collected in memory. Cancelling the view discards the reply and leaves any write in progress.

## App, display and speech

| Call | Arguments | Result |
| --- | --- | --- |
| `app.info` | `[]` | JSON object with identifier, name, version and build. Missing fields are empty strings. |
| `battery.lowPower` | `[]` | Boolean power saving mode. |
| `locale.calendar` | `[]` | Time zone, firstWeekday (Sunday is 1) and uses24hourClock. |
| `sensors.acceleration`, `sensors.gyroscope`, `sensors.magnetometer` | `[]` | One x, y, z reading in g, radians per second or microteslas respectively. Declare motion permission. Missing hardware returns 503 and a two second timeout returns 504. |
| `screen.orientation` | `[]` | Layout based on display dimensions, portrait, landscape or square. |
| `screen.info` | `[]` | Screen width and height in points and display scale. |
| `screen.brightness` | `[]` | Current brightness from 0 to 1. Display reads return 503 when the view has no window. |
| `screen.keepAwake` | `[true]` or `[false]` | Changes the app-wide idle timer. Send false when the activity ends. |
| `speech.speak` | `["Welcome to Tour"]` | Queues text in the system voice. Success means queued. |
| `speech.stop` | `[]` | Stops the app's speech queue immediately. |

The simulator module tests use SQLite files in a temporary directory and inject display, idle timer and speaker operations. Check actual display brightness, auto-lock and spoken output on an iPhone.
