# Plasma desktop preview

Run a Blood app in a Qt Widgets window. The desktop host builds the same Blood source as the mobile app and loads its native shared library. Blood owns state and handles events. Python and Qt render the controls. No web server or WebView runs.

From the repository root with Blood 0.0.28 and Python 3.13 on your path, run:

```sh
python3 -m venv .build/desktop-env
source .build/desktop-env/bin/activate
python -m pip install -r standalone/desktop/requirements.txt
standalone/plasma desktop examples/counter
standalone/plasma desktop standalone/desktop/form
```

Close the first window to run the next command. The form edits a local greeting and a switch. It never changes system notification settings. Only run projects you trust. Each launch compiles and runs native code locally.

## What works

The preview supports rows, columns, labels, buttons, single-line text fields and switches. Click a button or type in the field to send events to the Blood app. Resizing updates the window dimensions in `v.env`. The host uses Qt layouts and the iOS compatibility value for `v.env.platform`, so avoid branches that assume UIKit is available.

The examples have been tested on macOS. Windows and Linux library paths are included but unverified. Use `python standalone/desktop/build.py examples/counter` on systems without Bash. This is a development host. Scrolling, animated frames, gestures, native service calls and full mobile style parity are outside this preview. Unsupported operations display an error.

## Bundle a local app

Install the optional packager inside the same environment. Pick a new output path each time.

```sh
python -m pip install PyInstaller==6.22.3
standalone/plasma desktop examples/counter --bundle .build/desktop/Counter.app
.build/desktop/Counter.app/Contents/MacOS/Counter --smoke
```

On macOS, open Counter.app from Finder. The bundle includes Python, Qt and the compiled Blood library so you can close the development shell. Packaging adds significant size. The command builds for the current host. It does not configure distribution signing or notarization. On Linux and Windows use an output directory without the .app suffix and keep its contents together.

## Repeat the checks

```sh
standalone/plasma desktop examples/counter --smoke
standalone/plasma desktop standalone/desktop/form --smoke
```

The counter check presses More twice and Less once, then resizes and checks the value again. The form check enters a name, changes the switch and resets both fields. For a headless run, set `QT_QPA_PLATFORM=offscreen` before running the checks.
