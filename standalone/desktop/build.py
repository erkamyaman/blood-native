import argparse
import importlib.util
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser(description="Run a Blood app in a desktop window")
parser.add_argument("app", type=Path)
mode = parser.add_mutually_exclusive_group()
mode.add_argument("--smoke", action="store_true")
mode.add_argument("--bundle", type=Path, metavar="OUTPUT")
args = parser.parse_args()
if importlib.util.find_spec("_tkinter") is None:
    parser.error("Install Python with Tk support (see standalone/desktop/README.md)")
if not shutil.which("blood"):
    parser.error("Install Blood 0.0.28 and put blood on PATH")
source = args.app.resolve() / "src"
if not (source / "package.blood").is_file():
    parser.error("Expected an app with src/package.blood")
out = root / ".build" / "desktop"
out.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory(dir=out) as tmp:
    project = Path(tmp)
    shutil.copytree(source, project / "src")
    shutil.copytree(root / "blood/native", project / ".blood-native/native")
    shutil.copytree(root / "standalone/host", project / ".blood-native/host")
    (project / "workspace.blood").write_text(
        'Workspace { members: ["src", ".blood-native/native", ".blood-native/host"], toolchain: "0.0.28" }'
    )
    ext = {"win32": ".dll", "darwin": ".dylib"}.get(sys.platform, ".so")
    library = project / ("app" + ext)
    build = subprocess.run(
        [
            "blood",
            "build",
            "bn_host",
            "--release",
            "--emit",
            "cdylib",
            "-o",
            str(library),
        ],
        cwd=project,
        check=False,
    )
    if build.returncode:
        sys.exit(build.returncode)
    if args.bundle:
        if importlib.util.find_spec("PyInstaller") is None:
            parser.error("Install PyInstaller 6.22.3 to bundle an app")
        name = args.app.resolve().name
        if not re.fullmatch(r"[a-zA-Z][a-zA-Z0-9_-]{0,63}", name):
            parser.error(
                "Use a short project directory name with letters, digits, underscores or hyphens"
            )
        target = args.bundle.absolute()
        if target.exists() or target.is_symlink():
            parser.error("Choose a new output path")
        folder = project / "dist"
        program = name.capitalize()
        result = subprocess.run(
            [
                sys.executable,
                "-m",
                "PyInstaller",
                "--windowed",
                "--onedir",
                *(["--strip"] if sys.platform == "linux" else []),
                "--name",
                program,
                "--distpath",
                str(folder),
                "--workpath",
                str(project / "build"),
                "--specpath",
                str(project),
                "--add-binary",
                str(library) + ":.",
                str(root / "standalone/desktop/window.py"),
            ],
            cwd=project,
            check=False,
        )
        if result.returncode:
            sys.exit(result.returncode)
        bundle = folder / (program + ".app" if sys.platform == "darwin" else program)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(bundle, target, symlinks=True)
        print(target)
        sys.exit(0)
    process = subprocess.run(
        [
            sys.executable,
            "-B",
            str(root / "standalone/desktop/window.py"),
            str(library),
            args.app.resolve().name,
        ]
        + (["--smoke"] if args.smoke else []),
        check=False,
    )
    sys.exit(process.returncode)
