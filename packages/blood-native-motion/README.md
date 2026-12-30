# Blood Native Motion

Phase turns 400 points into a ring, helix, bloom and globe. The phone and the Bloodshot film sample the same Blood function. This alpha ships editable Blood source, a frame clock for Expo, an optional sound callback and a local CLI. Bloodshot runs on the development machine. No renderer ships in the phone app.

## Try the lab

Use Node 22.18 or newer, Blood 0.0.27 and the [Blood Native build tools](https://github.com/erkamyaman/blood-native#readme). Run these commands in an empty directory. For a local build, set PACK to the absolute path of the npm archive instead.

```sh
PACK=blood-native-motion@0.1.0-alpha.5
npx --yes --package="$PACK" blood-native-motion demo
npm install "$PACK"
npm test
npx expo start --go --localhost --port 8097
```

For sound, append `--sound /path/to/hit.wav` to the demo command before installing. Use a short recording you can distribute. The lab uses four Expo Audio players. The default demo is silent. Tap Play sequence or pick a shape. Drag sideways to scrub and vertically to rotate. Resume continues from that instant. Reset restores the original camera and ring. Wide layouts separate the sculpture and controls. Expo supplies window dimensions and safe areas but no live hinge bounds. Haptics require a phone.

### Play the Bloodshot film on the phone

Use the [export instructions](#export) to render your Phase timeline. In a fresh directory, use the same package and pass the rendered file to the generator.

```sh
npx --yes --package="$PACK" blood-native-motion demo --film /absolute/path/to/phase.mp4
npm install "$PACK"
npm test
npx expo start --go
```

Choose a shape, open **Bloodshot film**, then tap **Play film**. **Live controls** returns to the shape you left. The movie is a recording of the exported timeline. A drag changes the live view only. To change the film, render again and replace `Phase.mp4`. The generator copies the file into the app, so use a clip you can distribute.

## Add to an existing app

Run `npm install "$PACK"` and `npx blood-native-motion init` in a Blood Native app with a src/package.blood file and the app namespace. The CLI refuses to overwrite existing files. Review and commit the two new source files. They belong to your app and npm updates leave them untouched.

- Use `Progress {}` in state. Call `reverse()` on tap or `drag(d, displayed, across, down)` on drag. The last two values define the travel vector in points. Draw with `motion_progress(mut v, "phase", s.reveal, native.SMOOTH)`.
- Apply `press_motion(style)`, `sheet_motion(style, progress, travel)` and `stagger_motion(style, progress, index, count)`. Respect the environment's reduce_motion flag when drawing.
- Edit src/timeline.blood. The sculpture function takes milliseconds and two particle indices and returns a 3D point. Use `keyframe(ms, start, end, a, b)` for clamped interpolation and `crosses(previous, now, cue)` for a forward cue. The demo issues sound and haptic commands together. Hardware latency varies.
- Register the optional clock in your Expo entry file. Pass a callback to play preloaded sounds. Listen for clock events from Blood while playing and drop the listener when stopped. See example/main.blood for the complete flow.

```js
import { services } from 'blood-native'
import { motionService } from 'blood-native-motion'
import 'blood-native/entry'

services.add('motion', motionService())
```

## Export

Set BLOODSHOT_DIR to a configured [Bloodshot](https://github.com/anomalyco/bloodshot) source checkout with scripts/bloodshot and src/examples/studies. Use trusted source only. The CLI compiles your timeline in a temporary native_motion study and removes that study afterward. Keep that name free. Bloodshot retains its compiled cache.

```sh
export BLOODSHOT_DIR=/absolute/path/to/bloodshot
npx blood-native-motion render src/timeline.blood phase.mp4
```

The default film renders the sculpture from its default angle at 1920 × 1080 and 60 fps. For another design pass `--painter my-film.blood` with a Bloodshot entry point in namespace bloodshot.native_motion. Start from film/main.blood. The shared source must be pure Blood and use namespace app. The renderer changes only its namespace. Native views, device input and Expo services stay in the app. Add `--sound hit.wav` for FFmpeg to mix hits at the four literal millisecond cues in the supplied timeline.

## Record a change

On macOS, open the demo in Expo Go on a booted iPhone simulator. Install FFmpeg and put bloodshot on PATH, or set BLOODSHOT_PROJECT and BLOODSHOT_PROJECT_RENDER to the compiled project and project_render tools.

```sh
npx blood-native-motion motion comparison.mp4 --base-url exp://127.0.0.1:8097
npx blood-native-motion capture take.mp4 --seconds 10
npx blood-native-motion compare base.mp4 head.mp4 review.mp4
npx blood-native-motion opencode
```

Motion records the demo's before and after deep links in the same build. Capture each revision separately for a PR. Capture accepts an executable and arguments after `--` to drive a trusted local test. The comparison ends with the shorter clip and saves its Bloodshot project alongside the silent video. Keep both inputs beside it. The optional OpenCode command /motion accepts three local paths. Nothing uploads automatically.

### Midnight

Run `blood-native-motion midnight` in an empty directory with the motion package available. Install dependencies, then use `npx expo run:ios` for the optional Duo hinge module. Drag sideways to split the face. Release to follow the hinge again. The cover uses 23:59 and the inner display reveals midnight. These are story times.

The example uses a frame from the Blood Native Awaken film. Blood Native draws the two masked halves and samples the ember path in real time. Bloodshot renders the eclipse separately with the same path and reveal curve. With Bloodshot configured, run `blood-native-motion render src/timeline.blood eclipse.mp4 --painter film.blood`.

## Crossfire on iPhone Duo

Run these in an empty directory with the toolchain below. The flight command creates an editable app, a local Expo module and a Bloodshot painter.

```sh
PACK=blood-native-motion@0.1.0-alpha.5
npx --yes --package="$PACK" blood-native-motion flight
npm install "$PACK"
npm test
npx expo run:ios --device "iPhone Duo"
```

Start closed, then open the Duo in landscape. Flick across the court to throw the ball. Split releases twelve more balls. Merge returns to one. Pause freezes play and Reset clears the score. Each crossing of the main ball triggers a burst.

The iOS build uses UIHingeInteraction on iOS 27.1 or newer. The angle in radians drives acceleration toward the crease. Expo Go and devices without a hinge use the flat trajectory. Screen size determines where the court fits. The center line marks the midpoint of the inner display.

To render a scripted throw on a development machine with Bloodshot configured, run the command below. The app and film share fly and spark in src/timeline.blood. The film uses a fixed bend and initial velocity. It does not record your gestures.

```sh
npx blood-native-motion render src/timeline.blood crossfire.mp4 --painter film.blood
```
