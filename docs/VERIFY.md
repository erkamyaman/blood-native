# Find a broken path

Write one thing that should stay true. The verifier draws your app, finds buttons by their stable paths and tries shorter sequences first. You don't have to record the bug.

## Check navigation before building

Run `npx blood-native verify --structure` from the app directory. It tries both platforms without a rule file. Add `--platform android` to check only Android.

A navigation stack accepts screens. Putting an image or a row directly inside `v.stack` can crash Android. Wrap each page in `v.screen`, or use `v.col` for a vertical layout. Native tab containers need `v.tab` children. Give each sibling a distinct key.

The verifier checks the rendered tree at launch and along the paths it explores. It reports the first problem for each platform and saves a regression test. These checks also run with a text rule, even when its `when` condition is false. They cannot check unvisited screens or infer app rules such as the expected length of a login code.

If app code traps during the search, for example when a sort overflows an integer, the verifier repeats the search with path logging. It saves a test only if the same trap occurs at the same app source line during replay. Keep input data deterministic. A trap in the compiler or library may only produce a diagnostic.

## Try it

The [inbox fixture](../packages/blood-native/tests/verify-navigation) deliberately loses its message list after you return from a message. Its rule says that whenever the tab reads Inbox the title should also read Inbox.

```json
{
  "when": ["screen/tab", "Inbox"],
  "expect": ["screen/title", "Inbox"],
  "depth": 4
}
```

From the repository root, copy the app so you can edit it.

```sh
app="$(mktemp -d)/inbox"
cp -R packages/blood-native/tests/verify-navigation "$app"
cli=packages/blood-native/bin/blood-native.mjs
node "$cli" verify --project "$app"
node "$cli" test --project "$app"
```

The first command finds Open → Back to Inbox. It checks that each generated test really fails on the final expectation before writing it to `src/verified_regression_tests.blood`. The second command runs both tests again. You should see Unavailable where you expected Inbox.

Change `s.screen = 2` to `s.screen = 0` in the copy's `src/main.blood`. Run both commands again. Keep the generated tests so a later change can't quietly bring back the bug. [Repeat the taps on the simulators](../packages/blood-native/tests/verify-navigation/README.md) to check the platform views too.

## Check your app

Save a rule in `verify.json` next to your app's `src` directory. Use an alternative filename to keep multiple rules.

```sh
npx blood-native verify
npx blood-native verify feed.json --platform android --out src/feed_tests.blood
```

| Field | Meaning |
| --- | --- |
| expect | Required pair of view path and exact text. A missing view also fails. |
| when | Optional path and exact text that must match before checking the expectation. |
| depth | Maximum actions per sequence. Defaults to 4, up to 64. |
| limit | Maximum sequences including the starting screen. Defaults to 256, up to 4096. |
| taps | Optional list of allowed paths. Omit or leave empty to try every discovered tap. |
| waitMs | Add a possible timer step of 1 to 5000 ms at each level. Default 0 disables waits. |

Exit 0 means the expectation held within the search bounds. Exit 1 with a failed result gives you a reproducer. Exit 2 means the search hit its sequence limit, never reached the condition or could not try every tap you listed. Check `missingTaps` for misspelled paths or controls that need a longer sequence. Build errors also exit nonzero and print a diagnostic. A different existing file will never be overwritten.

Try the [news example](../examples/replay/verify.json) to see why order matters. Five controls simulate requests and replies. The verifier tries their orderings, including repetitions, without reading the saved trace.

```sh
node packages/blood-native/bin/blood-native.mjs verify --project examples/replay --out "$(mktemp -d)/feed_tests.blood"
```

## What this covers

The command runs trusted app code in Blood's test runtime with both iOS and Android environments by default. Select one with `--platform ios` or `--platform android`. It uses the same draw and message handlers as the app. It does not drive a phone, hit a real server or check pixels. Use predictable initial data and model external replies as actions. Stable, recordable tap paths and optional waits are the search space. For other gestures use [replay](REPLAY.md).

Two identical screens may have different pending work, so the verifier keeps separate histories. The number of paths can grow quickly. Narrow the list of taps before raising the limit.
