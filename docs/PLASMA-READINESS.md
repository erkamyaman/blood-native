# Plasma release checklist

Plasma is ready for development trials. Keep the Expo build available while you validate your app. The [coverage report](STANDALONE-COVERAGE.md) describes the layout cases tested so far.

## Before shipping a pilot

- Build a signed release for each platform with an app-specific ID, version, assets, permission text and only the capabilities the app uses. New projects use a [minimal profile](../standalone/README.md#app-permissions-and-version). Projects without a profile still include Tour resources and module declarations. Verify upgrades preserve data and installing a second app cannot open the first app's files or links.
- On a real iPhone and Android phone, deny, grant and revoke microphone, camera and location access. Interrupt recording, lock the phone and background the app. Verify that indicators turn off and drafts are handled correctly.
- Force a Blood trap during startup, recording and playback. Verify that the recovery screen is accessible and no old callback affects the new session. Check that a trap requires a fresh process even when the handle closes successfully. Malformed output without a trap still allows restart after a successful close. Engine tests inject traps at the native boundary. Separate simulator tests exercise the restart controls. The engine suites now cover malformed messages. Check cyclic graphs and partial updates separately.
- Kill and reopen the process with an incoming link. Check saved state, migrations, offline recovery and slow or failed requests.
- Run primary journeys with VoiceOver, TalkBack, large text and right-to-left content. Check baselines and nested percentages against reference layouts.
- Measure cold start, dropped frames and memory in release builds on target hardware. Repeat navigation and media use for 30 minutes. Investigate sustained memory growth and collect symbolicated crash reports before expanding the pilot.

## Native message checks

Both hosts cap a single Blood output batch at 64 MiB. They stop the engine on truncated operations, invalid lengths, unknown operation or value codes, missing references and inconsistent buffer retry sizes. The simulator suites include a successful buffer resize. They do not guarantee that graph references are acyclic or undo work already applied before a bad operation.

Run `python3 standalone/tests/packaging.py` and the [cold launch check](../standalone/README.md#app-permissions-and-version) on disposable simulator installs. The profile fixture checks that a missing Tour video returns 404, all six disabled module groups return 403, and a saved value survives a cold launch from a link. It does not simulate a version upgrade or OS-level permission revocation.

## Known recovery issue

On Android API 36 arm64 with Blood 0.0.25, 30 ordinary activity recreations with a 1 MiB vector held native allocations near 16 MiB. In the same process, 30 forced bounds traps with that payload increased native allocations from 19.89 to 51.02 MiB. The restart button recovered the UI, but `bn_close` returned zero after a trap. Switching to scoped box access also retained memory.

On the iOS 27.2 arm64 simulator, 30 forced bounds traps with the same payload retained 31.12 MiB of allocated memory. Ordinary engine recreation grew allocations by at most 3,120 bytes per 30 cycles. The Swift engine was released each time, but cleanup failed in all 150 measured trap cycles. This probe ran the engine directly without the restart UI.

Both hosts block new engines after a failed open, step, output retry or close. Engines that were already open stop and release their resources before their next step. The trap tests open a second engine before the failure and verify that it closes once without calling into the failed runtime to advance the app. Closing the handle cannot recover locals lost inside a trapped call. This also covers a failed close during ordinary teardown. On iOS quit from the app switcher. On Android use the app settings to force stop and reopen. Malformed output with a successful close still allows an in-app restart. This limits repeated losses but cannot reclaim the first trapped allocation. See [Blood issue #950](https://github.com/anomalyco/blood/issues/950).

In an engine-only probe with a 1 MiB vector, the first failed step retained 1.036 MiB on iOS and 1.025 MiB on Android. Another 59 attempts to start engines in the same process were refused. Allocations grew by 64 bytes over those attempts on each simulator. Refused opens are not successful recoveries.

Keep this as a release blocker until the host can reclaim the failed runtime or isolate it, then repeat the measurement on both platforms.

## Repeatable checks

Run `standalone/tests/create.sh` for project isolation. Run `standalone/ios/tests/run.sh <simulator-udid>` for iOS. Then run `standalone/ios/tests/playback.sh <simulator-udid>` to check the network sample in a separate simulator app.

On Android, run `standalone/plasma run android examples/tour <emulator-id>`, then `python3 standalone/android/tests/tour.py <emulator-id>`. Set `PLASMA_TEST_VIDEO=1` on the Python command to verify playback and pause. Run `standalone/android/tests/render/run.sh`, `standalone/android/tests/services.sh`, `standalone/android/tests/engine/run.sh` and `standalone/android/tests/recovery/run.sh` with the same emulator ID. Run these native checks on both hosts before release. The default Linux workflow alone cannot establish device readiness.
