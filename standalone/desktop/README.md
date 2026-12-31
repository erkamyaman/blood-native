# Plasma desktop

Run the same Blood app on macOS, Windows and Linux. Blood handles state and events in a native shared library. Python renders the controls with Tk. Only open trusted projects because the build runs local native code.

## Run from the repository root

Install Blood 0.0.28 and Python 3.13 with Tk. Check that `blood --version` works and `python -m tkinter` opens a window. On Windows install LLVM and Visual Studio Build Tools with the C++ workload and Windows SDK. On Linux install clang and the Tk package for your Python version, and use a graphical session. On macOS install Xcode command line tools and a Tk-enabled Python.

```sh
python standalone/desktop/build.py examples/counter
python standalone/desktop/build.py standalone/desktop/form
```

Use python3 if needed. With Bash you can also run `standalone/plasma desktop examples/counter`. Close the first window before starting the next app.

## Package for the current system

Install the packager in a virtual environment with `python -m pip install -r standalone/desktop/requirements.txt`. Choose a new output path.

| System | Command | Open |
| --- | --- | --- |
| macOS | `python standalone/desktop/build.py examples/counter --bundle dist/Counter.app` | Counter.app |
| Windows | `python standalone/desktop/build.py examples/counter --bundle dist/Counter` | dist/Counter/Counter.exe |
| Linux | `python standalone/desktop/build.py examples/counter --bundle dist/Counter` | dist/Counter/Counter |

Keep the entire output folder together. It contains Python, Tk and the Blood library. Build on each target OS. Distribution signing, notarization and installers are separate steps.

## Test

Run `python standalone/desktop/check.py` after installing the packager. On headless Linux use `xvfb-run -a python standalone/desktop/check.py`. The checks build and launch both examples from source and as bundles. They press More twice and Less once, resize the window, type into a field, check selection and focus, submit with Return, toggle a switch and reset the form. Each bundle must fit within 48 MiB, counting regular files once and excluding symlinks.

## Scope

This preview supports rows, columns, labels, buttons, single-line fields and switches. It uses Tk layout and the iOS compatibility value for `v.env.platform`. Avoid branches that assume UIKit is available. Scrolling, animation, gestures, native service calls and full mobile style parity are outside the preview.
