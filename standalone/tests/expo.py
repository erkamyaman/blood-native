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
    assert report['reviewPermissions'] == ['motion']
    manifest.write_text(json.dumps({'dependencies': {key: '*' for key in (
        'expo-calendar', 'expo-linking', 'expo-print', 'expo-web-browser', 'expo-camera', 'expo-audio')}}))
    report = json.loads(subprocess.check_output(command))
    assert report['kits'] == ['audio', 'camera', 'compose']
    assert report['reviewPermissions'] == ['camera', 'microphone']
    assert all(row['status'] == 'partial' for row in report['packages'])
    for invalid in ('{', '[]', '{"dependencies":[]}'):
        manifest.write_text(invalid)
        assert subprocess.run(command, capture_output=True).returncode == 2
