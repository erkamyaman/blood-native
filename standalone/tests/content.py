from pathlib import Path
import shutil
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as tmp:
    work = Path(tmp)
    shutil.copytree(root / 'updates/src', work / 'src')
    shutil.copytree(root.parent / 'blood/native', work / '.blood-native/native')
    (work / 'workspace.blood').write_text('Workspace { members: ["src", ".blood-native/native"], toolchain: "0.0.28" }')
    subprocess.run(['blood','test','app'],cwd=work,check=True)
    source = work / 'src/main.blood'
    feed = 'https://example.invalid/bulletin.json'
    source.write_text(source.read_text().replace('const SOURCE: str = ""', f'const SOURCE: str = "{feed}"'))
    subprocess.run(['blood','test','app'],cwd=work,check=True)
