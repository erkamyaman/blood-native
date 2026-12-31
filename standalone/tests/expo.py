import json
from pathlib import Path
import subprocess
import tempfile

plasma = Path(__file__).resolve().parents[1] / 'plasma'
with tempfile.TemporaryDirectory() as tmp:
    manifest = Path(tmp) / 'package.json'
    command = [plasma, 'expo', tmp, '--json']
    manifest.write_text(json.dumps({
        'dependencies': {'expo-sensors': '*', 'expo-unknown': '*', 'react': '*'},
        'devDependencies': {'expo-sensors': '*', '@expo/cli': '*'},
        'optionalDependencies': {'expo-sqlite': '*'},
        'peerDependencies': {'expo-widgets': '*'},
    }))
    original = manifest.read_bytes()
    report = json.loads(subprocess.check_output(command))
    assert manifest.read_bytes() == original
    assert report['kits'] == ['database', 'devices', 'services']
    assert [item['package'] for item in report['packages']] == [
        '@expo/cli', 'expo-sensors', 'expo-sqlite', 'expo-unknown', 'expo-widgets']
    assert [item['status'] for item in report['packages']] == [
        'unmapped', 'partial', 'partial', 'unmapped', 'partial']
    for invalid in ('{', '[]', '{"dependencies":[]}'):
        manifest.write_text(invalid)
        assert subprocess.run(command, capture_output=True).returncode == 2
