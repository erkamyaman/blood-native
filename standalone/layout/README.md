# Plasma layout

The iOS and Android builds compile this Blood package alongside the app. UIKit and Android Views measure text, draw controls and handle scrolling. Blood sizes and places each view. Expo still uses Fabric and its own layout engine.

## How a frame gets its size

The [adapter](adapter.c) walks the view tree in breadth-first order and measures text at its natural width. [Blood](src/plasma.blood) calculates content sizes from the leaves up, then assigns frames from the root down. The adapter asks native controls to measure again at their assigned width when necessary. It stops when the measured sizes settle or after eight passes.

The native interface takes separate style, work and frame buffers. Lengths count floats. Each node uses 64 style values, 16 scratch values and 10 frame values. The first four output values are the parent-relative left, top, width and height. Next come four insets and the requested text width. The final value is reserved. The adapter returns zero if the input is invalid, it cannot allocate its buffers or Blood rejects the tree. Both hosts skip placement and layout events for that root until the next successful draw.

Fixed-size trees can settle in one pass. Wrapping, aspect ratios and relative sizing can require additional passes. Each host keeps up to three recent layouts in a 192 KiB buffer per renderer. Reuse requires identical viewport dimensions, tree structure and encoded styles. Trees with native measurements always run the solver, as do trees too large for a slot. On a hit, the adapter copies frames without allocating solver buffers. When a node differs, the adapter reuses the matching style prefix and solves the entire tree.

Both hosts copy frames in a single call per root. On Android, a tree without text or layout listeners gets its frames in mount order directly from the solver or cache. The cache stores logical coordinates separately from the ordinary node frames. Callers of `BNNodeCalculateBatch` must read the returned buffer. Cache hits skip the individual node fields. Android converts them to pixels at the current density before returning to Java. Adjacent views that request layout from the same parent share one request. The renderer clears its view references after each root, even on failure. iOS applies simple frames directly and updates scroll content sizes after placing the children. The adapter writes them in mount order, including each parent before its children. Only mounted views get slots. Layout callbacks capture their values before the next root can reuse the buffer.

## Checks

Run these commands from this directory with Blood 0.0.26.

```sh
blood test
tests/native.sh
tests/run.sh IOS_SIMULATOR_UDID ANDROID_SERIAL
```

The native test uses Clang sanitizers and exercises the shared adapter. The last command needs Xcode, the Android NDK and two running arm64 simulators. It fetches a pinned Yoga 3.2.1 checkout as a comparison for the test executable only. Neither app downloads or links Yoga.

The comparison covers single lines, wrapping and nested trees before pixel rounding, with a tolerance of 0.001 points. It does not establish full CSS compatibility. Layout is left-to-right. Baseline alignment, deep percentage chains and native font differences need additional coverage. Test the actual screens as well.
