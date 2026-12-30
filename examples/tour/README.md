# Blood Native Tour

From the repository root, run `npm ci` with the pinned Blood compiler on your PATH. Run `node packages/blood-native/bin/blood-native.mjs test --project examples/tour` for the app tests.

Use the workspace package from the same checkout. The Pulse and Sheets screens need `scroll_y` and `accessibility_label`, which are missing from npm 0.2.2 and earlier.

For a development preview, change to `examples/tour` and run `npm start -- --go --lan`. Use a compatible Expo Go installation on the same Wi-Fi network and follow [Expo’s device instructions](https://docs.expo.dev/get-started/start-developing/). The Video screen depends on a separate player and a remote clip.

The first screen plays the launch title with a short chime once. The wordmark stays in place while the drop from the closing shot repeats with a soft sound from the Liquid synth. Reduce Motion and builds without Expo Video use the still mark. Tap **Explore demos** to open the menu. A link such as `tour://liquid` opens its demo directly. Going back returns to the menu.

The numbered menu groups the demos under **Motion & gestures**, **Native controls**, **More demos** and **Lab**. Open **Controls** to type a name, choose a blood type, toggle its visibility on the badge and in shared text, and preview the system share sheet. Reset clears both fields. On iOS with Expo UI available, the tour uses SwiftUI buttons and a menu picker through Expo UI. Other hosts fall back to Blood Native controls.

Open **Pulse**. Slowly slide up over the drop to open the iris. Slide down to reverse. Tap the artwork or Morph to move one pose forward with a selection haptic. Back out and reopen to reset. Enable Reduce Motion for discrete poses. Try Cards for a throw gesture, Sheets for native inputs, and Lists for a jump to row 5,000.

The drop takes inspiration from [Blood’s interactive WebAssembly demo](https://blood-lang.org/). Pulse uses 24 native shapes and springs. [Its source](src/pulse.blood) shows how to drive them from a vertical scroll offset.

Open **Places** and tap a drop. The sheet with the opening hours leaves the map in reach: drag it, or tap another drop. Pull the sheet up to cover the map, and down to close it.

## Camera

Open **Camera** at the end of the list on a real phone. Grant camera access to show a live rear-camera preview. Tap **Flip camera** to switch lenses. Tap **Scan a code** to read one QR code: the page shows its text, never opens it, and stops listening. **Scan again** starts anew. Flipping the camera or leaving the page stops the scanner too. Going back or putting the app in the background removes the preview. Returning checks permission again. If you deny permission and the phone can ask again, tap **Allow camera**. If it can't, tap **Open Settings**, allow camera access for Expo Go or your development build, then return to Camera. Expo Go also keeps its own answer for each project: after allowing access in Settings, go back and open Camera again. A build without `expo-camera` says so.

The demo uses Expo Camera for the preview and the QR scanner only. It does not request microphone access, save photos or upload frames. Start iOS Screen Recording separately if you want to capture the tour.

## Liquid

In the Expo version, open Liquid, tap a blob to splash it, then hold and drag to pull the fluid. The canvas fills the available space in either orientation. The upstream demo pauses animation with Reduce Motion.

[Anomaly](https://github.com/anomalyco) wrote the [Blood fluid simulation](https://github.com/anomalyco/blood/blob/8b1bc3813c07cb491d86aebfea9687aebc744663/site/airlock/ink.blood) and the [WebGL2 renderer and input handlers](https://github.com/anomalyco/blood/blob/8b1bc3813c07cb491d86aebfea9687aebc744663/site/Finale.tsx) for [blood-lang.org](https://blood-lang.org/#wasm). Tour hosts that exhibit inside an Expo WebView using Blood Native's native view bridge. The simulation runs as WebAssembly. This screen requires WebView, WebGL2 and WebAssembly.

The [upstream MIT license](fluid/LICENSE) covers the unmodified Finale source snapshot in `fluid/Finale.tsx.txt` and [airlock.wasm](https://github.com/anomalyco/blood/blob/8b1bc3813c07cb491d86aebfea9687aebc744663/site/wasm-bin/airlock.wasm). Metro extracts the renderer, embeds the binary locally and replaces the website shell with a touch surface. Tapping plays the original drop sound using Anomaly’s [sound synthesizer](https://github.com/anomalyco/blood/blob/8b1bc3813c07cb491d86aebfea9687aebc744663/site/vendor/landing-base/public/wasm/blood_sfx.wasm) and [buffer code](https://github.com/anomalyco/blood/blob/8b1bc3813c07cb491d86aebfea9687aebc744663/site/vendor/landing-base/src/landing/bloodSfx.ts) under the same MIT license. Website music and alternate colors are disabled. There are no remote script calls.

The first Expo build needs curl and network access to fetch the two WebAssembly files from the pinned upstream commit. Metro checks both SHA-256 digests before caching them in `fluid/.build` and verifies them on every build. The app runs the embedded files offline. Plasma skips this step.

Run `node fluid/check.cjs` to verify the binary and the splash and pull behavior. Restart Metro after changing the embed.


## Lab

Scroll to the end of the menu. Both Plasma and Expo use the same Blood pages.

- **Playground** updates a native label while you type. Change its size, weight or color and share the generated Blood snippet. Paste it inside a draw function with a view named `v`.
- **Repro** records up to 32 taps in a deliberately broken cart. Tap Add, Coupon, Coupon, Remove. The empty cart still has a discount. Minimize failure removes unnecessary taps, then Try fix replays the shorter trace with the coupon cleared. Share test exports a test for Tour. Save it as `examples/tour/src/cart_tests.blood` and run the app tests above. It should fail until you fix the actual cart logic. Try fix only changes the preview. If you fix the demo cart itself, update the original failure expectations in `repro_tests.blood` and both hosts’ Tour checks. They deliberately exercise the broken version.
- **Gallery** uses the 24 strips from Pulse. Drag horizontally to scrub through five shapes or tap a shape to jump to it. Tap the artwork or drag it up for details. Grab it again mid-transition to reverse.
- **Benchmarks** shows the three recorded launch rounds for each workload, in order, below its median. Choose Run locally for a separate test that recolors 100 or 400 cells 32 times. Its total includes timer delays and host scheduling. For the recorded results, the iPhone 18 Pro simulator ran iOS 27.2 on an M4 Mac. Search, select and append measure dispatch until the main loop went idle. Animation counts display ticks with fresh updates. Plasma started on the main thread in a separate process. The two other builds started in JavaScript and shared a process. The exact comparison revision is unverified. These figures are historical even when you open the page on Android.

On Plasma, Liquid runs a native wave simulation. Touch it to wake it. It stops drawing once the wave settles.
