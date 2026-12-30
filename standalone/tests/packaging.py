import json
import plistlib
from pathlib import Path
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parents[1]
android = '{http://schemas.android.com/apk/res/android}'
with tempfile.TemporaryDirectory() as tmp:
    app = Path(tmp)
    config = app / 'plasma.json'
    def generate(options, valid=True):
        config.write_text(json.dumps(options))
        for platform in ('ios', 'android'):
            result = subprocess.run([sys.executable, root / 'package.py', platform, app, app], capture_output=True)
            if valid:
                assert result.returncode == 0, result.stderr
            else:
                assert result.returncode == 2, result.stderr
        if valid:
            return plistlib.loads((app / 'Info.plist').read_bytes()), ET.parse(app / 'AndroidManifest.xml')

    def permissions(tree):
        return {p.get(android + 'name').split('.')[-1] for p in tree.findall('uses-permission')}

    info, manifest = generate({'version':'1.2.3', 'build':7, 'permissions':{'microphone':'Record a memo.'}})
    assert info['NSMicrophoneUsageDescription'] == 'Record a memo.'
    assert info['PlasmaModules'] == ['audio']
    assert info['CFBundleVersion'] == '7' and info['CFBundleShortVersionString'] == '1.2.3'
    assert manifest.getroot().get(android + 'versionCode') == '7'
    assert permissions(manifest) == {'INTERNET','ACCESS_NETWORK_STATE','RECORD_AUDIO'}
    info, manifest = generate({})
    assert not any(k.endswith('UsageDescription') for k in info)
    assert 'UIAppFonts' not in info and info['PlasmaModules'] == []
    assert permissions(manifest) == {'INTERNET','ACCESS_NETWORK_STATE'}
    assert not manifest.findall('uses-feature')
    assert manifest.find('application/receiver') is None
    info, manifest = generate({'permissions':{'camera':'Scan codes.', 'location':'Find nearby stops.', 'biometrics':'Unlock notes.', 'notifications':'Send reminders.', 'motion':'Rotate the map.'}})
    assert info['NSFaceIDUsageDescription'] == 'Unlock notes.'
    assert 'CAMERA' in permissions(manifest) and 'POST_NOTIFICATIONS' in permissions(manifest)
    assert manifest.find('application/receiver') is not None
    assert 'PlasmaShortcuts' not in info
    info, manifest = generate({'shortcuts': {'k': 'Search'}})
    assert info['PlasmaShortcuts'] == {'k': 'Search'}
    assert any(item.get(android+'name') == 'plasma.shortcuts' and item.get(android+'value') == 'k'
               for item in manifest.findall('application/meta-data'))
    for bad in [{'shortcuts': {'cmd': 'Search'}}, {'shortcuts': {'k': ''}}, {'shortcuts': []}, {'permissions':{'camra':'scan'}}, {'permissions':{'camera':' '}}, {'build':True}, {'build':0}, {'version':'abc'}, {'name':'oops'}, []]:
        generate(bad, False)
    print('Passed profile validation, versions and permission isolation')
