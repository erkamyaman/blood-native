from zipfile import ZipFile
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
    def disabled(profile):
        generate(profile)
        subprocess.run([sys.executable, root / 'package.py', 'build-kits', app, app, 'android'], check=True)
        return set((app / 'disabled.txt').read_text().splitlines())

    info, manifest = generate({'kits':[], 'permissions':{'bluetooth':'Find a sensor.'}})
    assert info['NSBluetoothAlwaysUsageDescription'] == 'Find a sensor.'
    assert 'NFCReaderUsageDescription' not in info
    assert permissions(manifest) == {'INTERNET','ACCESS_NETWORK_STATE','BLUETOOTH','BLUETOOTH_ADMIN',
                                     'BLUETOOTH_SCAN','BLUETOOTH_CONNECT','ACCESS_FINE_LOCATION'}
    declarations = {e.get(android+'name').split('.')[-1]:e for e in manifest.findall('uses-permission')}
    assert declarations['ACCESS_FINE_LOCATION'].get(android+'maxSdkVersion') == '30'
    assert declarations['BLUETOOTH_SCAN'].get(android+'usesPermissionFlags') == 'neverForLocation'
    info, manifest = generate({'permissions':{'bluetooth':'Find.', 'location':'Locate.'}})
    fine = [e for e in manifest.findall('uses-permission') if e.get(android+'name').endswith('FINE_LOCATION')]
    assert len(fine) == 1 and fine[0].get(android+'maxSdkVersion') is None
    info, manifest = generate({'permissions':{'nfc':'Read a tag.'}})
    assert info['NFCReaderUsageDescription'] == 'Read a tag.'
    assert 'NSBluetoothAlwaysUsageDescription' not in info
    assert permissions(manifest) == {'INTERNET','ACCESS_NETWORK_STATE','NFC'}
    disabled({'kits':[], 'permissions':{'bluetooth':'Find.', 'location':'Locate.'}})
    assert 'boolean LOCATION = true;' in (app / 'Kits.java').read_text()
    disabled({'kits':[], 'permissions':{'bluetooth':'Find.'}})
    assert 'boolean LOCATION = false;' in (app / 'Kits.java').read_text()
    radios = disabled({'kits':[], 'permissions':{'nfc':'Read.'}})
    assert (app / 'radios.txt').read_text().splitlines() == ['TagReader']
    assert radios == disabled({'kits':[]})
    assert (app / 'radios.txt').read_text() == ''
    for invalid in (0, 1, "false", {}, [], None):
        generate({'widget': invalid}, False)
    info, manifest = generate({'kits': [], 'widget': True, 'version':'1.2.3', 'build':9})
    receiver = manifest.find('application/receiver')
    assert receiver.get(android+'name') == '.PlasmaWidget'
    assert receiver.get(android+'exported') == 'false'
    assert receiver.find('meta-data').get(android+'resource') == '@xml/plasma_widget'
    assert permissions(manifest) == {'INTERNET','ACCESS_NETWORK_STATE'}
    bundle = app / 'Tour.app'
    extension = bundle / 'PlugIns/PlasmaWidget.appex'
    extension.mkdir(parents=True)
    (bundle / 'Info.plist').write_bytes(plistlib.dumps(info))
    subprocess.run([sys.executable, root / 'ios/widget/package.py', app], check=True)
    widget = plistlib.loads((extension / 'Info.plist').read_bytes())
    assert widget['CFBundleIdentifier'] == info['CFBundleIdentifier'] + '.widget'
    assert widget['CFBundleVersion'] == '9' and widget['CFBundleShortVersionString'] == '1.2.3'
    assert widget['NSExtension']['NSExtensionPointIdentifier'] == 'com.apple.widgetkit-extension'
    for name in ('identifier.plist', 'widget.plist'):
        entitlements = plistlib.loads((app / name).read_bytes())
        assert entitlements['com.apple.security.application-groups'] == [widget['PlasmaWidgetGroup']]
    assert not disabled({'widget':True})
    assert (app / 'widget.txt').read_text() == 'enabled'
    assert not disabled({})
    assert (app / 'widget.txt').read_text() == 'disabled'
    minimal = disabled({'kits': []})
    assert len(minimal) == 12
    assert disabled({'kits': ['services']}) == minimal - {'Services'}
    assert disabled({'kits': ['devices']}) == minimal - {'Services', 'DeviceServices'}
    assert 'boolean CAMERA = false;' in (app / 'Kits.java').read_text()
    assert disabled({'kits': ['video', 'database']}) == minimal - {'FilmView','Database'}
    enabled = {'camera':'Camera','microphone':'Audio','biometrics':'Biometrics',
               'motion':'DeviceServices','location':'DeviceServices','notifications':'DeviceServices'}
    for name, kit in enabled.items():
        assert disabled({'kits': [], 'permissions': {name: 'Needed.'}}) == minimal - ({kit, 'Services'} if kit == 'DeviceServices' else {kit})
    info, manifest = generate({'kits':['camera','biometrics','audio']})
    assert info['PlasmaModules'] == []
    assert permissions(manifest) == {'INTERNET','ACCESS_NETWORK_STATE'}
    for bad in [None, 'audio', {}, [1], ['typo'], ['camera','camera']]:
        generate({'kits':bad}, False)
    for bad in [{'shortcuts': {'cmd': 'Search'}}, {'shortcuts': {'k': ''}}, {'shortcuts': []}, {'permissions':{'camra':'scan'}}, {'permissions':{'camera':' '}}, {'build':True}, {'build':0}, {'version':'abc'}, {'name':'oops'}, []]:
        generate(bad, False)
    print('Passed profile validation, versions and permission isolation')

with tempfile.TemporaryDirectory() as tmp:
    apk = Path(tmp) / 'Test.apk'
    with ZipFile(apk, 'w') as archive:
        archive.writestr('AndroidManifest.xml', b'abc')
    app = Path(tmp) / 'Test.app'
    app.mkdir()
    info = plistlib.dumps({'CFBundleExecutable': 'Test'})
    (app / 'Info.plist').write_bytes(info)
    (app / 'Test').write_bytes(b'123')
    for artifact, size, unpacked in [(apk, apk.stat().st_size, 3), (app, len(info)+3, len(info)+3)]:
        cmd = [root / 'plasma', 'size', artifact, '--json', '--max-bytes']
        result = subprocess.run(cmd + [str(size)], capture_output=True, check=True)
        report = json.loads(result.stdout)
        assert report['bytes'] == size and report['unpacked'] == unpacked
        assert report['largest'][0]['name'] in ('AndroidManifest.xml', 'Info.plist')
        over = subprocess.run(cmd + [str(size-1)], capture_output=True)
        assert over.returncode == 1 and over.stderr == b'Over budget by 1 byte\n'
    apk.write_bytes(b'invalid')
    (app / 'Info.plist').write_bytes(b'<?xml broken')
    for artifact in (apk, app, Path(tmp) / 'missing.apk'):
        result = subprocess.run([root / 'plasma', 'size', artifact], capture_output=True)
        assert result.returncode == 2 and b'Traceback' not in result.stderr

with tempfile.TemporaryDirectory() as tmp:
    app = Path(tmp)
    (app / 'plasma.name').write_text('bulletin\n')
    command = [root / 'plasma', 'content', app, '--version', '2', '--title', 'Yeni', '--text', 'İyi günler']
    result = subprocess.run(command, capture_output=True, check=True)
    assert json.loads(result.stdout) == dict(app='bulletin', schema=1, version=2, title='Yeni', text='İyi günler')
    for key, value in [('--version','0'),('--version','2100000001'),('--title',' '),('--title','ü'*49),('--text','x'*1025)]:
        bad = command.copy()
        bad[bad.index(key)+1] = value
        assert subprocess.run(bad, capture_output=True).returncode == 2
