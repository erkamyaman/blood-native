import subprocess
import sys
import tempfile
from pathlib import Path


def run(*args):
    subprocess.run(args, check=True, timeout=180)


root = Path(__file__).resolve().parents[2]
build = root / "standalone/desktop/build.py"
with tempfile.TemporaryDirectory() as folder:
    for source in ("examples/counter", "standalone/desktop/form"):
        app = root / source
        name = app.name.capitalize()
        bundle = Path(folder) / (name + ".app" if sys.platform == "darwin" else name)
        run(sys.executable, build, app, "--smoke")
        run(sys.executable, build, app, "--bundle", bundle)
        executable = bundle / (name + ".exe" if sys.platform == "win32" else name)
        if sys.platform == "darwin":
            executable = bundle / "Contents/MacOS" / name
            run("codesign", "--verify", "--deep", "--strict", bundle)
        run(executable, "--smoke")
        size = sum(
            p.stat().st_size
            for p in bundle.rglob("*")
            if not p.is_symlink() and p.is_file()
        )
        print(f"{name} bundle: {size:,} bytes", flush=True)
        if size > 48 * 1024 * 1024:
            raise RuntimeError("Desktop bundle exceeded 48 MiB")
